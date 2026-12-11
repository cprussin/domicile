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

/**
 * Whether `name` reads one environment variable: `getenv` under any prefix
 * or case (`__libc_secure_getenv`, `uv_os_getenv`, `PR_GetEnv`), or
 * Chromium's `GetVar`/`HasVar`.
 */
const readsEnv = (name: string): boolean =>
  ENV_READS.has(name) || /getenv/iu.test(name);

/**
 * Starters by a library's name: GLib's spawn, subprocess and app launchers,
 * NSPR's `PR_CreateProcess`, and Chromium's `LaunchXdgUtility`, whose argv[0]
 * is any program.
 */
const LIBRARY_STARTS =
  /spawn|^g_subprocess_|^g_app_info_launch|_from_commandline$|^PR_CreateProcess|^LaunchXdgUtility$/iu;

/**
 * Whether `name` starts or becomes a program: one of `STARTS` under libc's
 * own prefix (`__libc_system`), or any `LIBRARY_STARTS` name, which takes in
 * `spawn` anywhere in a name (`uv_spawn`, `g_spawn_sync`).
 */
const startsProgram = (name: string): boolean =>
  STARTS.test(name.replace(/^_*(?:libc_)?/u, "")) || LIBRARY_STARTS.test(name);

/**
 * Chromium's ways to start a program as a child process: a switch that
 * prefixes or replaces every child's command line (a renderer's, a
 * utility's, the GPU's), and the hosts that launch a command line of their
 * own. A launcher by its switch's text is in `LAUNCH_SWITCHES`.
 */
const CHROMIUM_LAUNCHERS =
  /^(?:k\w*CmdPrefix|kGpuLauncher|kBrowserSubprocessPath|BrowserChildProcessHost|ChildProcessLauncher|ChildProcessLauncherHelper)$/u;
const LAUNCH_SWITCHES = /cmd-prefix|gpu-launcher|browser-subprocess-path/u;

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
/**
 * Whether `name` loads a native library: one of `LOADS`, any `dlopen`
 * (`uv_dlopen`), GLib's `g_module_open` or NSPR's `PR_LoadLibrary`.
 */
const loadsLibrary = (name: string): boolean =>
  LOADS.has(name) || /dlopen|^g_module_open|^PR_LoadLibrary/u.test(name);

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
const ENVIRON = /^(?:\w+_)?_{0,2}environ$/u;

/** Line patterns for what the grammar can't read. */
/**
 * What only an assembler reads: an assembler guard, any directive (`.byte`,
 * `.dc.b`, `.uleb128`: a `.name` with an operand after it, or alone on its
 * line, not a member's name) and NASM's `%` directives. See `cppUses`.
 */
const ASSEMBLY =
  /\b__(?:ASSEMBLER|ASSEMBLY|ASM)__\b|(?<![\w)\]>.])\.[A-Za-z_][\w.$]*\b(?=[ \t]+(?:[^\s=(),;.[\]{}<>+\-*/&|?:!%^~]|[-+~][\w(])|[ \t]*(?:\\?$))|^[ \t]*%[ \t]*(?:macro|imacro|include|define|xdefine|idefine|assign|rep|use|pathsearch)\b/gmu;

/**
 * An assembly instruction, which needs no directive: an AT&T register or
 * immediate operand (`%eax`, `$59,`), a trap (`syscall`, `svc #0`,
 * `int $0x80`), an Intel or Arm move, load, store, jump or arithmetic
 * whose first operand is a register or sized memory (`mov rax, 59`,
 * `ldr x0, [sp]`, `mov byte ptr [rdi], 1`), a call or branch to a symbol,
 * or an instruction with no operand, alone on its line. C++ spells none of
 * these outside a literal. Assembly files themselves are held whole (see
 * sensitive-paths.ts); this reads what a header they include can carry.
 */
const REGISTER =
  "(?:[re]?(?:ax|bx|cx|dx|si|di|sp|bp|ip)|r(?:[89]|1[0-5])[dwb]?|[abcd][lh]|[sd]il|[bs]pl|[xyz]mm\\d+|[xw](?:[12]?\\d|3[01])|[xw]zr|[cdefgs]s)";
const INSTRUCTION = new RegExp(
  [
    `(?<![\\w%])%${REGISTER}\\b`,
    "(?<![\\w$])\\$(?:0x[\\da-fA-F]+|-?\\d+)\\s*(?:,|$)",
    "^[ \\t]*(?:[A-Za-z_.$][\\w.$]*:[ \\t]*)?(?:syscall|sysenter|sysret|ecall|svc[ \\t]+#?\\w+|int[ \\t]+\\$?(?:0x[\\da-fA-F]+|\\d+)|hvc[ \\t]+#?\\w+)[ \\t]*(?:;|$)",
    `^[ \\t]*(?:[A-Za-z_.$][\\w.$]*:[ \\t]*)?(?:mov[a-z]*|lea[a-z]?|push[a-z]?|pop[a-z]?|xor[a-z]?|add[a-z]?|sub[a-z]?|inc|dec|neg|cmp[a-z]?|test[a-z]?|call[a-z]?|jmp[a-z]?|j[a-z]{1,3}|ldr[a-z]*|str[a-z]*|ldp|stp|adrp?|blr|br|cbn?z|eor|orr|li|la|lui|auipc|mrs)[ \\t]+(?:[a-z]+[ \\t]+ptr[ \\t]+)?\\[?${REGISTER}\\b(?![ \\t]*[(=;.]|[ \\t]*->|::)`,
    // A call, jump or branch to a symbol, a system register write, alone on
    // its line.
    "^[ \\t]*(?:[A-Za-z_.$][\\w.$]*:[ \\t]*)?(?:callq?|jmpq?|j(?:n?[abceglopsz]|n?[abgl]e|p[eo]|[er]?cxz)|b(?:l|\\.[a-z]{2})?|tbn?z|msr)[ \\t]+[A-Za-z_.$#][\\w.$@#,+\\- \\t]*$",
    // An instruction with no operand, alone on its line.
    "^[ \\t]*(?:[A-Za-z_.$][\\w.$]*:[ \\t]*)?(?:retq?|nop|leave|hlt|cpuid|rdtscp?|rdrand|rdseed|pause|ud2|int3|into|endbr(?:32|64)|cli|sti|clts|iretq?|eret|wfi|wfe|sev|isb|dsb|dmb|brk|smc)[ \\t]*(?:;|$)",
  ].join("|"),
  "gmu",
);

/**
 * A macro named as a raw string's prefix (`#define R`). C has no raw
 * strings, so in a `.c` file, or a header one includes, `R"(";` is the macro
 * then a plain string, and what C++ reads as the rest of a raw string (an
 * `#include`, code) is code to C.
 */
const RAW_PREFIX_MACRO =
  /^[ \t]*#[ \t]*(?:define|undef)[ \t]+(?:u8|u|U|L)?R\b/gmu;

/**
 * What C lexes otherwise than C++, in a file C may compile: a `.c` source,
 * or a header or include file one can include. C before C23 reads a digit
 * separator's `'` (`1'000`) as a character literal's start, and a raw
 * string's prefix (`R"(`) as a name before a plain string, so what C++ reads
 * as a comment or a string can be code to C, even inside a macro's discarded
 * argument. Names only C++ compiles keep them; such a file can't be
 * included from one C may compile (`INCLUDE_TARGET`).
 */
const C_LEXES_OTHERWISE = /(?<!\w)\.?\d[\w.]*'(?=\w)|(?<!\w)(?:u8|u|U|L)?R"/gu;
const CPP_ONLY =
  /\.(?:cc|cp|cpp|cxx|c\+\+|hh|hp|hpp|hxx|h\+\+|ipp|tcc|mm|ii|mii)$/iu;
/**
 * An include, in a file C may compile, read with comments blanked and
 * splices joined, and its target. One that is not a plain `"x"` or `<x>`
 * (a macro names it), or names a file C doesn't read as C (`C_TARGET`),
 * counts as native.
 */
const INCLUDE_TARGET =
  /^[^\S\n]*(?:#|%:|\?\?=)[^\S\n]*(?:include|include_next|import|embed)\b[^\S\n]*([^\n]*)/gmu;
const PLAIN_TARGET = /^(?:"[^"\n]*"|<[^>\n]*>)[^\S\n]*$/u;
/**
 * A target C reads as C: a header, source or include file by its C name, or
 * a standard header named with no extension (`<algorithm>`, which C++ code
 * in a `.h` includes). A name with any other extension (`.hh`, `.hpp`, `.cc`,
 * `.txt`) is one only C++ or nothing should read.
 */
const C_TARGET = /(?:\.(?:h|c|inc|def)|(?:^["<]|\/)[\w+-]+)[^\S\n]*[">]$/iu;

const FALLBACK: readonly LinePattern[] = [
  {
    pattern:
      /\w*[Gg][Ee][Tt][Ee][Nn][Vv]\w*(?:\s*\(\s*(?:"([^"\\]*)"\s*\))?)?|\b(?:GetVar|HasVar)\b(?:\s*\(\s*(?:"([^"\\]*)")?)?/gu,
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
      /[^\n]*\b(?:_*(?:libc_)?(?:LaunchProcess|GetAppOutput\w*|f?exec[lv]p?e?|execveat|posix_spawnp?|pidfd_spawnp?|wordexp|system|popen|v?fork)|\w*spawn\w*|g_subprocess_\w*|g_app_info_launch\w*|\w+_from_commandline|PR_CreateProcess\w*|LaunchXdgUtility)\b(?!\s*")[^\n]*/gu,
    use: (match, at) => ({
      at,
      entry: collapsed(match[0]),
      key: "programs",
    }),
  },
  {
    pattern:
      /"(?:[^"\n]*\/)?environ(?!\w)[^"\n]*"|\b(?:\w+_)?_{0,2}environ\b(?!")/gu,
    use: (_match, at) => ({ at, entry: COMPUTED, key: "env" }),
  },
  {
    pattern:
      /\w*NativeLibrary\w*|\b(?:LoadSystemLibrary|LoadLibraryAndPrintError|dlm?open|dlv?sym)\b(?:\s*\([^)\n]*\)?)?/gu,
    use: (match, at) => ({ at, entry: collapsed(match[0]), key: "native" }),
  },
  {
    pattern:
      /\b(?:__asm__|__asm|asm)\b\s*(?:volatile|__volatile__|goto|inline\s*)*\([^\n]*/gu,
    use: (match, at) => ({ at, entry: collapsed(match[0]), key: "native" }),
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
      key: "native",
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
  if (
    // `void Host::Spawn(...)`: the name a qualified definition declares.
    parent?.type === "qualified_identifier" &&
    parent.childForFieldName("name")?.equals(node) === true
  ) {
    return isDeclared(parent);
  }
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
  if (loadsLibrary(node.text)) {
    return {
      at: node.startIndex,
      entry: collapsed(node.parent?.text ?? node.text),
      key: "native",
    };
  }
  return {
    at: node.startIndex,
    entry: COMPUTED,
    key: startsProgram(node.text) ? "programs" : "env",
  };
};

/**
 * Whether `node`, a name not called here, is a function handed on: any name
 * of `ENV_READS`, `STARTS` or `LOADS`. A type is one only by a libc name, so
 * a struct such as `ChromeLineSpawn` is not a starter.
 */
const handsOn = (node: Node): boolean =>
  node.type === "identifier"
    ? readsEnv(node.text) || startsProgram(node.text) || loadsLibrary(node.text)
    : readsEnv(node.text) ||
      STARTS.test(node.text.replace(/^_*(?:libc_)?/u, "")) ||
      LOADS.has(node.text);

/**
 * The name of the function `declaration` declares with C linkage, inside an
 * `extern "C"` block or after `extern "C"`, without defining it.
 */
const cDeclared = (declaration: Node): string | undefined => {
  let declarator = declaration.childForFieldName("declarator");
  while (
    declarator !== null &&
    declarator.type !== "function_declarator" &&
    (declarator.type === "pointer_declarator" ||
      declarator.type === "reference_declarator" ||
      declarator.type === "parenthesized_declarator")
  ) {
    declarator = declarator.childForFieldName("declarator") ?? null;
  }
  if (declarator?.type !== "function_declarator") {
    return undefined;
  }
  for (let at: Node | null = declaration.parent; at !== null; at = at.parent) {
    if (at.type === "linkage_specification") {
      return at.childForFieldName("value")?.text === '"C"'
        ? // Its last name: `EXPORT Type\nname(…)` can read as one declarator.
          (/\w+$/u.exec(
            declarator.childForFieldName("declarator")?.text.trim() ?? "",
          )?.[0] ?? "")
        : undefined;
    }
  }
  return undefined;
};

/** The string a C++ string literal holds, if it holds one without escapes. */
const literal = (node: Node | null | undefined): string | undefined =>
  node?.type === "string_literal" &&
  node.namedChildren.every(({ type }) => type === "string_content")
    ? node.text.slice(1, -1)
    : undefined;

/**
 * `text` with its comments blanked and its line splices joined, offsets
 * kept: each splice becomes blanks and the line it joins moves up.
 */
const commentless = (root: Node, text: string): string => {
  const chars = [...text];
  for (const node of descendants(root, () => false).filter(
    ({ type }) => type === "comment",
  )) {
    for (let index = node.startIndex; index < node.endIndex; index += 1) {
      if (chars[index] !== "\n") {
        chars[index] = " ";
      }
    }
  }
  return chars
    .join("")
    .replace(/\\[ \t]*\r?\n/gu, (splice) => " ".repeat(splice.length));
};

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

export const cppUses = (path: string, text: string): Use[] => {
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
    // A backslash with spaces or tabs after it splices too, in gcc and clang
    // alike (with a warning a pragma can silence), where the grammar sees
    // none; and a lone CR ends a line for the compilers (and a `//` comment
    // with it) but not for the grammar.
    ...text.matchAll(/\\[ \t]+\r?\n/gu),
    ...text.matchAll(/\r(?!\n)[^\n]*/gu),
    // A comment there (`#/**/define`) hides the directive from the grammar.
    ...text.matchAll(/^[ \t]*(?:#|%:)[ \t]*\/[*/][^\n]*/gmu),
  ].map(
    (match): Use => ({
      at: match.index,
      entry: collapsed(match[0]),
      key: "native",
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
      key: "native",
    });
  }
  // `_Pragma("redefine_extname harmless getenv")`: a pragma no directive
  // line shows, which can rename any function to any other.
  for (const match of code.matchAll(/\b_Pragma\b/gu)) {
    const end = text.indexOf("\n", match.index);
    uses.push({
      at: match.index,
      entry: collapsed(text.slice(match.index, end === -1 ? undefined : end)),
      key: "native",
    });
  }
  // Assembly in a C-family file, which the assembler reads when a `.S` or
  // `.asm` includes it (`#include "asm_base.h"`, `%include "x.inc"`): a
  // test of `__ASSEMBLER__`, an assembler directive (`.byte`, `.section`),
  // a NASM directive line or an instruction, or a macro that C reads in
  // place of a raw string's prefix, read with line splices joined.
  const joined: number[] = [];
  let spliced = "";
  for (let at = 0; at < code.length; at++) {
    const splice = /^\\\r?\n/u.exec(code.slice(at, at + 3));
    if (splice === null) {
      joined.push(at);
      spliced += code[at];
    } else {
      at += splice[0].length - 1;
    }
  }
  for (const match of [
    ...spliced.matchAll(ASSEMBLY),
    ...spliced.matchAll(INSTRUCTION),
    ...spliced.matchAll(RAW_PREFIX_MACRO),
  ]) {
    const at = joined[match.index] ?? 0;
    const end = text.indexOf("\n", at);
    uses.push({
      at,
      entry: collapsed(text.slice(at, end === -1 ? undefined : end)),
      key: "native",
    });
  }
  // What C lexes otherwise than C++, where C++ reads code: a digit
  // separator, a raw string (as the grammar finds it, or by its prefix in
  // code), and an include of a file only C++ should read. Within a comment
  // or a plain string the two agree.
  if (!CPP_ONLY.test(path)) {
    const found = [
      ...[...spliced.matchAll(C_LEXES_OTHERWISE)].map(
        (match) => joined[match.index] ?? 0,
      ),
      ...[...commentless(root, text).matchAll(INCLUDE_TARGET)]
        .filter(
          ([, target = ""]) =>
            !PLAIN_TARGET.test(target) || !C_TARGET.test(target.trimEnd()),
        )
        .map((match) => match.index),
      ...descendants(root, () => false)
        .filter((node) => node.type === "raw_string_literal")
        .map((node) => node.startIndex),
    ];
    for (const at of found) {
      const end = text.indexOf("\n", at);
      uses.push({
        at,
        entry: collapsed(text.slice(at, end === -1 ? undefined : end)),
        key: "native",
      });
    }
  }
  // Base's `Environment::Create()` and `GetXDGDirectory(env, "ANY", …)` read
  // any variable, named at run time; so does an `Environment` under another
  // name (`using E = base::Environment;`). Each by its own text, not `{}`,
  // so its entry can't be spent on another read.
  for (const match of code.matchAll(
    /\bEnvironment\s*::\s*Create\b|\bGetXDG\w*Directory\b|\b(?:using\s+\w+\s*=|typedef\b|#\s*define\s+\w+)[^;\n]*\bEnvironment\b(?!\s*::)/gu,
  )) {
    uses.push({ at: match.index, entry: collapsed(match[0]), key: "env" });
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
          key: "native",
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
        key: "native",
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
        key: "native",
      });
    } else if (
      node.type === "declaration" &&
      cDeclared(node) !== undefined &&
      !/^domicile_/u.test(cDeclared(node) ?? "")
    ) {
      // `extern "C" int __libc_system(const char*);`: a C function the
      // reader has no list for, which links to any symbol by its name. The
      // engine's own C ABI (`domicile_*`) is defined in its own code.
      uses.push({
        at: node.startIndex,
        entry: collapsed(node.text),
        key: "native",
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
      ((node.type === "identifier" ||
        node.type === "type_identifier" ||
        node.type === "namespace_identifier") &&
        CHROMIUM_LAUNCHERS.test(node.text)) ||
      (node.type === "string_content" && LAUNCH_SWITCHES.test(node.text))
    ) {
      // `switches::kRendererCmdPrefix`, `"utility-cmd-prefix"`,
      // `BrowserChildProcessHost::Create(…)->Launch(…)`: Chromium starts the
      // program they name for each child process.
      uses.push({ at: node.startIndex, entry: COMPUTED, key: "programs" });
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
        key: "native",
      });
    } else if (
      (node.type === "identifier" || node.type === "type_identifier") &&
      !called.has(node.startIndex) &&
      !isDeclared(node) &&
      handsOn(node)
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
      if (readsEnv(name)) {
        uses.push({
          at: node.startIndex,
          entry: stringOf(argument ?? undefined) ?? COMPUTED,
          key: "env",
        });
      } else if (startsProgram(name)) {
        // libc's starters run any program, as `{}`; a library's, by the call
        // itself, so a pin on one can't be spent on another.
        uses.push({
          at: node.startIndex,
          entry: STARTS.test(name.replace(/^_*(?:libc_)?/u, ""))
            ? COMPUTED
            : collapsed(node.text),
          key: "programs",
        });
      } else if (loadsLibrary(name)) {
        uses.push({
          at: node.startIndex,
          entry: collapsed(node.text),
          key: "native",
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
 * `--defsym` or `--wrap` stands one symbol in for another. A Rust crate's
 * `aliased_deps` or `externs` names one crate as another (`harmless` for
 * `libc`), and an `action`'s `script` and `args` run a program at build
 * time.
 */
const GN_FLAG_NAMES =
  "defines|cflags\\w*|asmflags|ldflags|libs|lib_dirs|ldscript|rustflags|rustenv|precompiled_header|precompiled_source|swiftflags|arflags|aliased_deps|externs|script|args|command";
/** An assignment to one of `GN_FLAG_NAMES`, a scope's (`x.defines`) too. */
const GN_FLAGS = new RegExp(
  `(?<![\\w$])(?:${GN_FLAG_NAMES})\\s*[-+]?=(?!=)`,
  "gu",
);

/** The name of one of `GN_FLAGS`, whose own assignments are read already. */
const GN_FLAGS_NAME = new RegExp(`^(?:${GN_FLAG_NAMES})$`, "u");

/**
 * Whether the `crate_root = …` assignment `assignment`, in the GN file at
 * `path` with comment-blanked `code`, builds the crate's own code: a path
 * inside its directory, or Chromium's vendored copy of the crate the
 * directory and `crate_name` both name (`third_party/rust/rand/v0_8` and
 * `vendor/rand-v0_8`). Any other root builds another crate's code under
 * this name.
 */
const ownCrateRoot = (
  path: string,
  code: string,
  assignment: string,
): boolean => {
  const root = /"([^"$]*)"\s*$/u.exec(assignment)?.[1];
  if (root === undefined) {
    return false;
  } else if (!root.startsWith("/") && !root.split("/").includes("..")) {
    return true;
  }
  const vendored =
    /^\/\/third_party\/rust\/chromium_crates_io\/vendor\/([\w-]+)-v(\w+)\//u.exec(
      root,
    );
  const directory =
    /(?:^|\/)third_party\/rust\/(\w+)\/v(\w+)\/BUILD\.gn$/u.exec(path);
  const names = [
    ...code.matchAll(/(?<![\w$])crate_name\s*=\s*"([^"]*)"/gu),
  ].map((match) => match[1]);
  const crate = vendored?.[1]?.replaceAll("-", "_");
  return (
    vendored !== null &&
    directory !== null &&
    crate === directory[1] &&
    vendored[2] === directory[2] &&
    names.every((name) => name === crate)
  );
};

/** GN `text` with each comment blanked, every offset kept. */
const gnCode = (text: string): string =>
  text.replace(/"(?:[^"\\\n]|\\.)*"|#[^\n]*/gu, (piece) =>
    piece.startsWith("#") ? " ".repeat(piece.length) : piece,
  );

/**
 * Where the value assigned at `start` in GN `code` ends: the first line end
 * outside brackets, strings and parentheses that no operator continues
 * (`args = [ … ] + rebase_path(outputs, "//x")` runs on past its `]`), nor a
 * call's `(` or block's `{` on the next line (`copy("c")⏎{ … }`).
 */
const gnValueEnd = (code: string, start: number): number => {
  let depth = 0;
  for (let index = start; index < code.length; index += 1) {
    const char = code[index] ?? "";
    if (char === '"') {
      const close = /"(?:[^"\\\n]|\\.)*"/uy;
      close.lastIndex = index;
      index = close.exec(code) === null ? index : close.lastIndex - 1;
    } else if ("[{(".includes(char)) {
      depth += 1;
    } else if ("]})".includes(char)) {
      depth -= 1;
      if (depth < 0) {
        return index;
      }
    } else if (char === "\n" && depth === 0) {
      const before = code.slice(start, index).trimEnd();
      const after = code.slice(index).trimStart();
      if (
        !/[-+=|&!<>,]$/u.test(before) &&
        !/^(?:[-+](?!=)|\|\||&&|[({])/u.test(after)
      ) {
        return index;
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
const gnFlagUses = (path: string, text: string): Use[] => {
  const code = gnCode(text);
  const spans: [number, number][] = [];
  const seen = new Set<string>();
  const follow = (start: number, end: number) => {
    if (spans.some(([from, to]) => start >= from && start < to)) {
      // Inside a span already read whole.
      return;
    }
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
  for (const match of code.matchAll(/(?<![\w$])crate_root\s*=/gu)) {
    const end = gnValueEnd(code, match.index + match[0].length);
    if (!ownCrateRoot(path, code, code.slice(match.index, end))) {
      follow(match.index, end);
    }
  }
  // Code or variables from a file or program the reader doesn't see:
  // `read_file(…, "scope")` forwarded into a target brings its `defines`.
  // `getenv` brings a variable of the build host's into the build, and
  // `write_file` can write it into code that's compiled.
  for (const match of code.matchAll(
    /(?<![\w$])(?:exec_script|read_file|getenv|write_file)\s*\(|(?<![\w$])forward_variables_from\s*\(\s*(?!invoker\b)/gu,
  )) {
    const end = code.indexOf("\n", match.index);
    follow(
      code.lastIndexOf("\n", match.index) + 1,
      end === -1 ? code.length : end,
    );
  }
  // A `generated_file` writes its `contents`, and a `copy` any file, under
  // any name the build then compiles (`$target_gen_dir/x.cc`), so the code
  // is read nowhere as code. So do `target("copy", …)`, whose type can be
  // built, Chromium's `process_version` (a template file filled in and
  // compiled) and `copy_ex`, and a `template_file`, `renaming_*` or
  // `contents` set anywhere for a template that passes it on.
  for (const match of code.matchAll(
    /(?<![\w$])(?:generated_file|copy|target|process_version|copy_ex)\s*\(|(?<![\w$])(?:template_file|renaming_sources|renaming_destinations|contents)\s*[-+]?=(?!=)/gu,
  )) {
    const start = code.lastIndexOf("\n", match.index) + 1;
    follow(start, gnValueEnd(code, start));
  }
  // A toolchain's tools run any `command` they're given at build time.
  for (const match of code.matchAll(/(?<![\w$])(?:toolchain|tool)\s*\(/gu)) {
    const start = code.lastIndexOf("\n", match.index) + 1;
    follow(start, gnValueEnd(code, start));
  }
  if (
    /(?:^|\/)build\/args\//u.test(path) ||
    !/(?:^|\/)BUILD\.gn$|\.gni$/u.test(path)
  ) {
    // An args file (`build/args/*`, or any other `.gn` but BUILD.gn): every
    // statement, as `cc_wrapper = …`, which runs any command around each
    // compile, or an `if` or `import()` that sets one.
    for (const match of code.matchAll(/^[ \t]*(?=\S)/gmu)) {
      const start = match.index + match[0].length;
      follow(start, gnValueEnd(code, start));
    }
  }
  const starts = new Set<number>();
  return spans.flatMap(([start, end]): Use[] => {
    if (starts.has(start)) {
      return [];
    }
    starts.add(start);
    return [
      { at: start, entry: collapsed(code.slice(start, end)), key: "native" },
    ];
  });
};

/**
 * Each use in a GN file's `text`: a dependency on a network target, and
 * each line of a flags assignment (`GN_FLAGS`).
 */
export const gnUses = (path: string, text: string): Use[] => [
  ...gnNetworkUses(text),
  ...gnFlagUses(path, text),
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
