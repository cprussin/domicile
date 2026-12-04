/**
 * What the engine's C++ and GN files use (./uses). C++ is read from its syntax
 * tree; a part the grammar can't read, as macros can leave, is read by line
 * patterns, so a use there is never passed over. GN is a build file: a
 * dependency on a network target is read from its lines.
 */
import type { Node } from "web-tree-sitter";
import { descendants, syntaxTree } from "./tree-sitter";
import type { LinePattern, Use } from "./use";
import {
  COMPUTED,
  collapsed,
  namesEnviron,
  patternUses,
  quoted,
  unescaped,
} from "./use";

/** Headers that reach the network. */
const NETWORK_HEADERS =
  /^(?:net\/|services\/network\/|content\/public\/browser\/(?:storage_partition|url_loader)|google_apis\/)/u;
/** Functions that read one environment variable, named by their argument. */
const ENV_READS = new Set(["getenv", "secure_getenv", "GetVar", "HasVar"]);
/** Functions that start or become a program, by a name nobody pins. */
const STARTS =
  /^(?:LaunchProcess|GetAppOutput\w*|execl|execlp|execle|execv|execvp|execve|execveat|execvpe|fexecve|posix_spawn|posix_spawnp|pidfd_spawnp?|wordexp|system|popen|fork|vfork)$/u;

/** Functions that load a native library: code the reader can't see. */
const LOADS = new Set([
  "GetFunctionPointerFromNativeLibrary",
  "LoadLibraryAndPrintError",
  "LoadNativeLibrary",
  "LoadNativeLibraryWithOptions",
  "LoadSystemLibrary",
  "dlmopen",
  "dlopen",
  "dlsym",
  "dlvsym",
]);
/** Chromium's native library types, which load code by any name. */
const NATIVE_LIBRARY = /NativeLibrary/u;
/**
 * The only attributes the reader passes: ones that change no symbol and run
 * nothing. Any other (`constructor`, `section`, `weakref("system")`,
 * `alias`, `ifunc`, `cleanup`) can run code before `main`, with the
 * environment as its third argument, or stand one function in for another.
 */
const SAFE_ATTRIBUTES = new Set([
  "always_inline",
  "clang::lifetimebound",
  "cold",
  "deprecated",
  "fallthrough",
  "hot",
  "likely",
  "maybe_unused",
  "no_unique_address",
  "nodiscard",
  "noinline",
  "noreturn",
  "unlikely",
  "unused",
  "visibility",
  "warn_unused_result",
]);
/** Where an attribute list starts: GNU's, Microsoft's or the standard's. */
const ATTRIBUTE_START = /\b__attribute__\b|\b__declspec\b|\[\[/gu;
/** C's array of the whole environment, by each name libc gives it. */
const ENVIRON = /^_{0,2}environ$/u;

/** Line patterns for what the grammar can't read. */
const FALLBACK: readonly LinePattern[] = [
  {
    pattern:
      /\b(?:secure_)?getenv\b(?:\s*\(\s*(?:"([^"\\]*)"\s*\))?)?|\b(?:GetVar|HasVar)\b(?:\s*\(\s*(?:"([^"\\]*)")?)?/gu,
    use: (match, at) => ({
      at,
      entry: match[1] ?? match[2] ?? COMPUTED,
      key: "env",
    }),
  },
  {
    // By its whole line, so a name only listed (`X(system, System)`) is
    // passed as that line, never as any start of a program.
    pattern:
      /[^\n]*\b(?:LaunchProcess|GetAppOutput\w*|exec[lv]p?e?|execveat|posix_spawnp?|pidfd_spawnp?|wordexp|system|popen|v?fork)\b(?!\s*")[^\n]*/gu,
    use: (match, at) => ({
      at,
      entry: collapsed(match[0]),
      key: "programs",
    }),
  },
  {
    pattern: /"(?:[^"\n]*\/)?environ(?!\w)[^"\n]*"|\b_{0,2}environ\b(?!")/gu,
    use: (_match, at) => ({ at, entry: COMPUTED, key: "env" }),
  },
  {
    pattern:
      /\w*NativeLibrary\w*|\b(?:LoadSystemLibrary|LoadLibraryAndPrintError|dlm?open|dlv?sym)\b(?:\s*\([^)\n]*\)?)?/gu,
    use: (match, at) => ({ at, entry: collapsed(match[0]), key: "eval" }),
  },
  {
    pattern:
      /\b(?:__asm__|__asm|asm)\b\s*(?:volatile|__volatile__|goto|inline\s*)*\([^\n]*/gu,
    use: (match, at) => ({ at, entry: collapsed(match[0]), key: "eval" }),
  },
  {
    pattern:
      /#include\s+"(?:net\/|services\/network\/|content\/public\/browser\/(?:storage_partition|url_loader)|google_apis\/)/gu,
    use: (_match, at) => ({ at, key: "network" }),
  },
];

/**
 * Each attribute list in `text` that holds an attribute outside
 * `SAFE_ATTRIBUTES`, or that doesn't close where the reader can see it (a
 * macro holding only `__attribute__`, or `[[`), by where it starts.
 */
const unsafeAttributes = (text: string): { at: number; text: string }[] =>
  [...text.matchAll(ATTRIBUTE_START)].flatMap((match) => {
    const start = match.index;
    let open = start + match[0].length;
    if (match[0] === "__attribute__") {
      const rest = /^\s*\(\(/u.exec(text.slice(open));
      if (rest === null) {
        return [{ at: start, text: match[0] }];
      }
      open += rest[0].length;
    } else if (match[0] === "__declspec") {
      const rest = /^\s*\(/u.exec(text.slice(open));
      if (rest === null) {
        return [{ at: start, text: match[0] }];
      }
      open += rest[0].length;
    }
    // The list, to the bracket that closes it, in pieces at its commas.
    let depth = 0;
    let end = open;
    const items: string[] = [""];
    for (; end < text.length; end += 1) {
      const char = text[end] ?? "";
      if (depth === 0 && (char === ")" || char === "]")) {
        break;
      } else if (char === "(" || char === "[") {
        depth += 1;
      } else if (char === ")" || char === "]") {
        depth -= 1;
      } else if (char === "," && depth === 0) {
        items.push("");
        continue;
      }
      items[items.length - 1] += char;
    }
    const names = items.map(
      (item) =>
        /^\s*([\w:]+)/u
          .exec(item)?.[1]
          ?.replace(/^(?:gnu|__gnu__)::/u, "")
          .replace(/^__(\w+)__$/u, "$1") ?? "",
    );
    const closed = end < text.length;
    return closed &&
      names.every((name) => name === "" || SAFE_ATTRIBUTES.has(name))
      ? []
      : [
          {
            at: start,
            text: text.slice(start, Math.min(end + 2, text.length)),
          },
        ];
  });

/**
 * Each use in `text`, C++ the grammar couldn't read or a macro's body,
 * starting at `offset`: by line patterns, and each attribute list the
 * reader can't pass.
 */
const unparsedUses = (text: string, offset: number): Use[] => [
  ...patternUses(FALLBACK, text, offset),
  ...unsafeAttributes(text).map(
    (attribute): Use => ({
      at: offset + attribute.at,
      entry: collapsed(attribute.text),
      key: "eval",
    }),
  ),
];

/** The name a call's function has, without its object or namespace. */
const calledName = (node: Node | null): string | undefined => {
  switch (node?.type) {
    case "identifier":
    case "field_identifier":
      return node.text;
    case "qualified_identifier":
      return calledName(node.childForFieldName("name"));
    case "field_expression":
      return calledName(node.childForFieldName("field"));
    case "template_function":
      return calledName(node.childForFieldName("name"));
    default:
      return undefined;
  }
};

/** The identifier naming a call's function, without its object or namespace. */
const calledNode = (node: Node | null): Node | null => {
  switch (node?.type) {
    case "qualified_identifier":
    case "template_function":
      return calledNode(node.childForFieldName("name"));
    case "field_expression":
      return calledNode(node.childForFieldName("field"));
    default:
      return node ?? null;
  }
};

/** Whether `node`, an identifier, is the name a declaration gives. */
const isDeclared = (node: Node): boolean => {
  const parent = node.parent;
  return (
    (parent?.type === "function_declarator" ||
      parent?.type === "init_declarator" ||
      parent?.type === "field_declaration" ||
      parent?.type === "declaration" ||
      parent?.type === "parameter_declaration" ||
      parent?.type === "pointer_declarator" ||
      parent?.type === "reference_declarator") &&
    parent.childForFieldName("declarator")?.equals(node) === true
  );
};

/** The use a function of `ENV_READS`, `STARTS` or `LOADS` handed on makes. */
const handedOn = (node: Node): Use => {
  if (LOADS.has(node.text)) {
    return {
      at: node.startIndex,
      entry: collapsed(node.parent?.text ?? node.text),
      key: "eval",
    };
  }
  return {
    at: node.startIndex,
    entry: COMPUTED,
    key: STARTS.test(node.text) ? "programs" : "env",
  };
};

/** The string a C++ string literal holds, if it holds one without escapes. */
const literal = (node: Node | null | undefined): string | undefined =>
  node?.type === "string_literal" &&
  node.namedChildren.every(({ type }) => type === "string_content")
    ? node.text.slice(1, -1)
    : undefined;

/** Each use in the C++ `text` of a file. */
/** `text` with its comments and string and character literals blanked. */
const outsideLiterals = (root: Node, text: string): string => {
  const chars = [...text];
  for (const node of descendants(root, () => false).filter(({ type }) =>
    LITERALS.has(type),
  )) {
    for (let index = node.startIndex; index < node.endIndex; index += 1) {
      if (chars[index] !== "\n") {
        chars[index] = " ";
      }
    }
  }
  return chars.join("");
};
const LITERALS = new Set([
  "char_literal",
  "comment",
  "raw_string_literal",
  "string_literal",
  "system_lib_string",
]);

export const cppUses = (_path: string, text: string): Use[] => {
  const root = syntaxTree("cpp", text);
  const bindings = new Map<string, number>();
  const strings = new Map<string, string | undefined>();
  for (const node of descendants(root, () => false)) {
    if (node.type === "init_declarator") {
      let declarator = node.childForFieldName("declarator");
      while (
        declarator !== null &&
        declarator.type !== "identifier" &&
        declarator.childForFieldName("declarator") !== null
      ) {
        declarator = declarator.childForFieldName("declarator");
      }
      if (declarator?.type === "identifier") {
        bindings.set(declarator.text, (bindings.get(declarator.text) ?? 0) + 1);
        strings.set(declarator.text, literal(node.childForFieldName("value")));
      }
    } else if (
      node.type === "parameter_declaration" ||
      node.type === "declaration"
    ) {
      const declarator = node.childForFieldName("declarator");
      if (declarator?.type === "identifier") {
        bindings.set(declarator.text, (bindings.get(declarator.text) ?? 0) + 1);
      }
    }
  }
  const stringOf = (node: Node | undefined): string | undefined =>
    node?.type === "identifier" && bindings.get(node.text) === 1
      ? strings.get(node.text)
      : literal(node);

  // A line splice between two tokens' characters (`get\⏎env`, `*\⏎/`)
  // joins them before the compiler reads them, but not before the grammar
  // does, so a name or a comment's end only the compiler sees: refused,
  // whatever it spells. A splice after a space, as macros end their lines,
  // joins nothing.
  // So does one between a directive's `#` and its name (`#  \⏎define`).
  const uses: Use[] = [
    ...text.matchAll(/(?:\w+|[^\s\\])(?:\\\r?\n)+(?:\w+|\S)/gu),
    ...text.matchAll(/^[ \t]*#(?:[ \t]*\\\r?\n)+[ \t]*\w*/gmu),
  ].map(
    (match): Use => ({
      at: match.index,
      entry: collapsed(match[0]),
      key: "eval",
    }),
  );
  // Digraphs and trigraphs (`%:define`, `<:<:gnu::constructor:>:>`) are
  // tokens the compiler reads and the grammar doesn't: refused outside
  // strings and comments. `<::` is `<` then `::`.
  const code = outsideLiterals(root, text);
  const lines = new Set<number>();
  for (const match of code.matchAll(
    /%:|<%|%>|<:(?!:[^:>])|:>|\?\?[=/'()!<>-]/gu,
  )) {
    const start = text.lastIndexOf("\n", match.index) + 1;
    if (lines.has(start)) {
      continue;
    }
    lines.add(start);
    const end = text.indexOf("\n", match.index);
    uses.push({
      at: match.index,
      entry: collapsed(text.slice(match.index, end === -1 ? undefined : end)),
      key: "eval",
    });
  }
  // `_Pragma("redefine_extname harmless getenv")`: a pragma no directive
  // line shows, which can rename any function to any other. Base's
  // `Environment::Create()` and `GetXDGDirectory(env, "ANY", …)` read any
  // variable, named at run time.
  for (const match of code.matchAll(
    /\b_Pragma\b|\bEnvironment\s*::\s*Create\b|\bGetXDG\w*Directory\b/gu,
  )) {
    uses.push(
      match[0] === "_Pragma"
        ? {
            at: match.index,
            entry: collapsed(
              text.slice(match.index, text.indexOf("\n", match.index) >>> 0),
            ),
            key: "eval",
          }
        : { at: match.index, entry: COMPUTED, key: "env" },
    );
  }
  const called = new Set<number>();
  for (const node of descendants(root, (node) => {
    if (node.type === "comment") {
      return true;
    } else if (node.type === "ERROR") {
      uses.push(...unparsedUses(node.text, node.startIndex));
      return true;
    } else if (node.type === "preproc_arg") {
      // A macro's body: read by line. `##` builds a name no line shows, and
      // `asm` or `main` hides where the reader looks for them (`AS volatile`,
      // `int M(…)`).
      uses.push(...unparsedUses(node.text, node.startIndex));
      if (
        node.text.includes("##") ||
        /\b(?:__asm__|__asm|asm|main)\b/u.test(node.text)
      ) {
        uses.push({
          at: node.startIndex,
          entry: collapsed(node.parent?.text ?? node.text),
          key: "eval",
        });
      }
      return true;
    } else {
      return false;
    }
  })) {
    if (node.type === "preproc_include") {
      const header = node.childForFieldName("path");
      if (
        header?.type === "string_literal" &&
        NETWORK_HEADERS.test(header.text.slice(1, -1))
      ) {
        uses.push({ at: node.startIndex, key: "network" });
      }
    } else if (node.type === "gnu_asm_expression") {
      uses.push({
        at: node.startIndex,
        entry: collapsed(node.text),
        key: "eval",
      });
    } else if (
      (node.type === "attribute_specifier" ||
        node.type === "attribute_declaration" ||
        node.type === "ms_declspec_modifier") &&
      unsafeAttributes(node.text).length > 0
    ) {
      uses.push({
        at: node.startIndex,
        entry: collapsed(node.text),
        key: "eval",
      });
    } else if (
      node.type === "function_declarator" &&
      node.childForFieldName("declarator")?.text.replace(/[()\s]/gu, "") ===
        "main" &&
      ((node.childForFieldName("parameters")?.namedChildren.length ?? 0) >= 3 ||
        node.childForFieldName("parameters")?.text.includes("...") === true)
    ) {
      // `main(argc, argv, envp)`, or `main(argc, argv, ...)`: the whole
      // environment as its third argument.
      uses.push({ at: node.startIndex, entry: COMPUTED, key: "env" });
    } else if (
      (node.type === "identifier" ||
        node.type === "type_identifier" ||
        node.type === "field_identifier" ||
        node.type === "namespace_identifier") &&
      NATIVE_LIBRARY.test(node.text) &&
      !called.has(node.startIndex)
    ) {
      uses.push({
        at: node.startIndex,
        entry: collapsed(node.parent?.text ?? node.text),
        key: "eval",
      });
    } else if (
      (node.type === "identifier" || node.type === "type_identifier") &&
      !called.has(node.startIndex) &&
      !isDeclared(node) &&
      (ENV_READS.has(node.text) ||
        STARTS.test(node.text) ||
        LOADS.has(node.text))
    ) {
      // `auto load = &dlopen`: the function handed on, to be called by
      // another name.
      uses.push(handedOn(node));
    } else if (node.type === "call_expression") {
      called.add(
        calledNode(node.childForFieldName("function"))?.startIndex ?? -1,
      );
      const name = calledName(node.childForFieldName("function")) ?? "";
      const [argument] =
        node.childForFieldName("arguments")?.namedChildren ?? [];
      if (ENV_READS.has(name)) {
        uses.push({
          at: node.startIndex,
          entry: stringOf(argument ?? undefined) ?? COMPUTED,
          key: "env",
        });
      } else if (STARTS.test(name)) {
        uses.push({ at: node.startIndex, entry: COMPUTED, key: "programs" });
      } else if (LOADS.has(name)) {
        uses.push({
          at: node.startIndex,
          entry: collapsed(node.text),
          key: "eval",
        });
      }
    } else if (
      // `extern char** environ`, or a path to /proc/<pid>/environ: every
      // variable at once.
      (node.type === "identifier" && ENVIRON.test(node.text)) ||
      ((node.type === "string_literal" || node.type === "raw_string_literal") &&
        namesEnviron(literal(node) ?? unescaped(quoted(node.text))))
    ) {
      uses.push({ at: node.startIndex, entry: COMPUTED, key: "env" });
    }
  }
  return uses;
};

/** A GN dependency on a network target. */
const GN_NETWORK = /"\/\/(?:net|services\/network|google_apis)[:/"]/gu;

/**
 * GN variables that hand the compiler or the linker flags: a define can
 * rename `getenv` (`H=getenv`), `-include` adds a header to every file, and
 * `--defsym` or `--wrap` stands one symbol in for another.
 */
const GN_FLAG_NAMES =
  "defines|cflags\\w*|asmflags|ldflags|libs|lib_dirs|ldscript|rustflags|rustenv|precompiled_header|precompiled_source|swiftflags|arflags";
/** An assignment to one of `GN_FLAG_NAMES`, a scope's (`x.defines`) too. */
const GN_FLAGS = new RegExp(
  `(?<![\\w$])(?:${GN_FLAG_NAMES})\\s*[-+]?=(?!=)`,
  "gu",
);

/** The name of one of `GN_FLAGS`, whose own assignments are read already. */
const GN_FLAGS_NAME = new RegExp(`^(?:${GN_FLAG_NAMES})$`, "u");

/** GN `text` with each comment blanked, every offset kept. */
const gnCode = (text: string): string =>
  text.replace(/"(?:[^"\\\n]|\\.)*"|#[^\n]*/gu, (piece) =>
    piece.startsWith("#") ? " ".repeat(piece.length) : piece,
  );

/**
 * Where the value assigned at `start` in GN `code` ends: past its closing `]`
 * for a list (strings skipped), else at the line's end.
 */
const gnValueEnd = (code: string, start: number): number => {
  let index = start;
  while (code[index] === " " || code[index] === "\t") {
    index += 1;
  }
  if (code[index] !== "[") {
    const end = code.indexOf("\n", index);
    return end === -1 ? code.length : end;
  }
  let depth = 0;
  for (; index < code.length; index += 1) {
    if (code[index] === '"') {
      const close = /"(?:[^"\\\n]|\\.)*"/uy;
      close.lastIndex = index;
      index = close.exec(code) === null ? index : close.lastIndex - 1;
    } else if (code[index] === "[") {
      depth += 1;
    } else if (code[index] === "]") {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
  }
  return code.length;
};

/**
 * Each GN flags assignment, and each assignment and `foreach` of the file's
 * variables it names (`ldflags += [ "--wrap=$f" ]` with `foreach(f,
 * _wrapped)` and `_wrapped = [ … ]`), as eval by its whole text, so any
 * change to one is a new entry.
 */
const gnFlagUses = (text: string): Use[] => {
  const code = gnCode(text);
  const spans: [number, number][] = [];
  const seen = new Set<string>();
  const follow = (start: number, end: number) => {
    spans.push([start, end]);
    const span = code.slice(start, end);
    // Each variable it reads: `$f` or `${f}` in a string, or a bare name.
    const names = [
      ...[...span.matchAll(/\$\{?([A-Za-z_]\w*)/gu)].map((match) => match[1]),
      ...[
        ...span
          .replace(/"(?:[^"\\\n]|\\.)*"/gu, '""')
          .matchAll(/[A-Za-z_]\w*/gu),
      ].map((match) => match[0]),
    ];
    for (const name of names) {
      if (
        name === undefined ||
        seen.has(name) ||
        /^(?:true|false|if|else|foreach)$/u.test(name) ||
        GN_FLAGS_NAME.test(name)
      ) {
        continue;
      }
      seen.add(name);
      for (const assigned of code.matchAll(
        new RegExp(`(?<![\\w$])${name}\\s*[-+]?=(?!=)`, "gu"),
      )) {
        const from = assigned.index;
        follow(from, gnValueEnd(code, from + assigned[0].length));
      }
      for (const loop of code.matchAll(
        new RegExp(`\\bforeach\\s*\\(\\s*${name}\\s*,`, "gu"),
      )) {
        const from = loop.index;
        const close = code.indexOf(")", from);
        follow(from, close === -1 ? code.length : close + 1);
      }
    }
  };
  for (const match of code.matchAll(GN_FLAGS)) {
    follow(match.index, gnValueEnd(code, match.index + match[0].length));
  }
  const starts = new Set<number>();
  return spans.flatMap(([start, end]): Use[] => {
    if (starts.has(start)) {
      return [];
    }
    starts.add(start);
    return [
      { at: start, entry: collapsed(code.slice(start, end)), key: "eval" },
    ];
  });
};

/**
 * Each use in a GN file's `text`: a dependency on a network target, and
 * each line of a flags assignment (`GN_FLAGS`).
 */
export const gnUses = (_path: string, text: string): Use[] => [
  ...gnNetworkUses(text),
  ...gnFlagUses(text),
];

/** A GN file's dependencies on a network target. */
const gnNetworkUses = (text: string): Use[] =>
  text.split("\n").reduce<{ at: number; uses: Use[] }>(
    ({ at, uses }, line) => ({
      at: at + line.length + 1,
      uses: /^\s*#/u.test(line)
        ? uses
        : [
            ...uses,
            ...[...line.matchAll(GN_NETWORK)].map(
              (match): Use => ({ at: at + match.index, key: "network" }),
            ),
          ],
    }),
    { at: 0, uses: [] },
  ).uses;
