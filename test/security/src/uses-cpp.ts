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
  /^(?:LaunchProcess|execl|execlp|execle|execv|execvp|execve|execvpe|fexecve|posix_spawn|posix_spawnp|system|popen|fork|vfork)$/u;

/** Functions that load a native library: code the reader can't see. */
const LOADS = new Set([
  "LoadNativeLibrary",
  "LoadNativeLibraryWithOptions",
  "dlmopen",
  "dlopen",
  "dlsym",
  "dlvsym",
]);
/**
 * Attributes that run a function before `main`, with the environment as its
 * third argument, or place it where the loader runs it.
 */
const RUNS_EARLY = /\b(?:constructor|init_priority|section)\b/u;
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
    pattern:
      /\b(?:LaunchProcess|exec[lv]p?e?|posix_spawnp?|system|popen|v?fork)\b(?!\s*")/gu,
    use: (_match, at) => ({ at, entry: COMPUTED, key: "programs" }),
  },
  {
    pattern: /"(?:[^"\n]*\/)?environ(?!\w)[^"\n]*"|\b_{0,2}environ\b(?!")/gu,
    use: (_match, at) => ({ at, entry: COMPUTED, key: "env" }),
  },
  {
    pattern:
      /\b(?:LoadNativeLibrary(?:WithOptions)?|dlm?open|dlv?sym)\b(?:\s*\([^)\n]*\)?)?/gu,
    use: (match, at) => ({ at, entry: collapsed(match[0]), key: "eval" }),
  },
  {
    pattern:
      /\b(?:__asm__|__asm|asm)\b\s*(?:volatile|__volatile__|goto|inline\s*)*\([^\n]*|__attribute__\s*\(\([^\n]*\b(?:constructor|init_priority|section)\b[^\n]*|\[\[[^\]\n]*\b(?:constructor|init_priority|section)\b[^\n]*/gu,
    use: (match, at) => ({ at, entry: collapsed(match[0]), key: "eval" }),
  },
  {
    pattern:
      /#include\s+"(?:net\/|services\/network\/|content\/public\/browser\/(?:storage_partition|url_loader)|google_apis\/)/gu,
    use: (_match, at) => ({ at, key: "network" }),
  },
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

  const uses: Use[] = [];
  const called = new Set<number>();
  for (const node of descendants(root, (node) => {
    if (node.type === "comment") {
      return true;
    } else if (node.type === "ERROR") {
      uses.push(...patternUses(FALLBACK, node.text, node.startIndex));
      return true;
    } else if (node.type === "preproc_arg") {
      // A macro's body: read by line, and `##` builds a name no line shows.
      uses.push(...patternUses(FALLBACK, node.text, node.startIndex));
      if (node.text.includes("##")) {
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
        node.type === "attribute_declaration") &&
      RUNS_EARLY.test(node.text)
    ) {
      uses.push({
        at: node.startIndex,
        entry: collapsed(node.text),
        key: "eval",
      });
    } else if (
      node.type === "function_declarator" &&
      node.childForFieldName("declarator")?.text === "main" &&
      (node.childForFieldName("parameters")?.namedChildren.length ?? 0) >= 3
    ) {
      // `main(argc, argv, envp)`: the whole environment as its third argument.
      uses.push({ at: node.startIndex, entry: COMPUTED, key: "env" });
    } else if (
      node.type === "identifier" &&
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

/** Each use in a GN file's `text`: a dependency on a network target. */
export const gnUses = (_path: string, text: string): Use[] =>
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
