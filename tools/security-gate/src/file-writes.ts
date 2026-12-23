/**
 * New places that write a file in the code a desktop runs. A file the session
 * reads at its start (`~/.bashrc`, an autostart entry, a systemd unit) runs
 * any program, with no policy entry naming it: no policy says which files a
 * package writes, so each place that does is held when it is new.
 */
import { parseSync } from "oxc-parser";
import type { Node } from "web-tree-sitter";

import type { ChangedContent } from "./changed-content";
import type { Finding } from "./finding";
import { isUncounted } from "./package-of";
import { descendants, syntaxTree } from "./tree-sitter";
import { RUST, SCRIPT } from "./use";
import { argumentsOf, factsOf, isTestOnly, pathText } from "./uses-rust";

/** What a desktop runs, as this reader parses it; the repository's own tools don't. */
export const mayWriteFiles = (path: string): boolean =>
  /^(?:apps|platform(?!\/core\/engine\/scripts\/)|shells)\//u.test(path) &&
  (RUST.test(path) || SCRIPT.test(path)) &&
  !isUncounted(path) &&
  !BUILD_ONLY.test(path);

/**
 * Flags each file whose code writes a file somewhere it didn't before the
 * change: once a file, naming each call. With no subject, so an approval
 * covers the file's whole change.
 */
export const fileWriteFindings = (
  contents: readonly ChangedContent[],
): Finding[] =>
  contents.flatMap(({ after, before, path }) => {
    if (after === undefined || !mayWriteFiles(path)) {
      return [];
    }
    const old = before === undefined ? [] : fileWrites(path, before);
    const added = fileWrites(path, after).filter((write) => {
      const at = old.indexOf(write);
      if (at !== -1) {
        old.splice(at, 1);
      }
      return at === -1;
    });
    return added.length === 0
      ? []
      : [
          {
            path,
            rule: "file-write",
            why: `It writes a file in a place it didn't before: ${[...new Set(added)].map(shown).join(", ")}.`,
          },
        ];
  });

const shown = (write: string): string =>
  `\`${write.length > 80 ? `${write.slice(0, 80)}…` : write}\``;

/** Each write in `text`, by its call and the path it names, whitespace collapsed. */
export const fileWrites = (path: string, text: string): string[] =>
  RUST.test(path) ? rustWrites(text) : scriptWrites(path, text);

const collapsed = (text: string): string =>
  text
    .replace(/\s+/gu, " ")
    .replace(/^\(\s|,?\s\)$/gu, "")
    .trim();

/**
 * A file the user's session, shell or tools run or obey at their next start.
 * Named in a string, it may be the path of a write already there.
 */
const STARTUP =
  /(?:^|[/~])\.(?:bash(?:rc|_profile|_login|_aliases|_logout)|profile|z(?:shrc|shenv|profile|login)|xinitrc|xprofile|xsession(?:rc)?|pam_environment|gitconfig|npmrc|inputrc)$|(?:^|\/)autostart(?:\/|$)|systemd\/user|(?:^|\/)environment\.d(?:\/|$)|authorized_keys|(?:^|\/)\.ssh(?:\/|$)|\.local\/bin|dbus-1\/services|fish\/conf\.d|git\/config$|(?:^|\/)(?:config|env)\.(?:nu|fish)$/u;

/**
 * Rust's calls that write, link or move a file. By the end of their path, as
 * a file may reach `fs` through its parent's `use` (`use super::*`).
 */
const RUST_WRITES =
  /(?:^|::)(?:fs::(?:write|copy|rename|hard_link|symlink|soft_link)|File::(?:create(?:_new|_buffered)?|options)|OpenOptions::(?:new|default)|(?:Named)?TempFile::(?:persist\w*|keep)|TempDir::keep)$|^fs_err::(?:write|copy|rename|hard_link)$|(?:^|::)(?:libc|rustix::fs|nix::(?:fcntl|unistd))::(?:open(?:at)?(?:64)?|openat2|creat|f(?:re)?open(?:64)?|mko?stemps?|rename(?:at2?|at_with)?|link(?:at)?|symlink(?:at)?|mknod(?:at)?|copy_file_range)$|^(?:glib|gio)::file_set_contents\w*$|^gio::File::for_path$/u;

/** Rust's own helpers that write to a path their caller names. */
const RUST_HELPERS =
  /(?:^|::)(?:index_file::write|screenshot::save|save_to_pdf::save|autostart::set|fresh_file::\w+)$/u;

/** Modules a glob brings a write's own name in from (`use std::fs::*`). */
const WRITERS_GLOB = /(?:^|::)(?:fs|libc|fcntl|unistd)$/u;

/** A `File`'s options that only read. */
const ONLY_READS =
  /^(?!.*\.\s*(?:write|append|create|create_new|truncate|custom_flags|mode)\s*\()/su;

/** The same calls in a macro's tokens, which no grammar reads, to their first argument's end. */
const RUST_TOKENS =
  /(?:\bfs\s*::\s*(?:write|copy|rename|hard_link|symlink)|\bFile\s*::\s*(?:create\w*|options)|\bOpenOptions\s*::\s*new|\b(?:libc|rustix\s*::\s*fs)\s*::\s*(?:open\w*|creat|rename\w*)|\b(?:index_file\s*::\s*write|screenshot\s*::\s*save|save_to_pdf\s*::\s*save|autostart\s*::\s*set|fresh_file\s*::\s*\w+)|\.\s*persist(?:_noclobber)?)\b(?:\s*\([^,()]{0,80})?/gu;

const rustWrites = (text: string): string[] => {
  const root = syntaxTree("rust", text);
  const facts = factsOf(root);
  const globs = [...new Set(facts.globs)].filter((glob) =>
    WRITERS_GLOB.test(glob),
  );
  /** What `path` may name: itself, or through this file's own `use`s. */
  const named = (path: string): string[] => {
    const plain = /^[\w:]+$/u.test(path) ? path : pathText(path);
    const [first = "", ...rest] = plain.split("::");
    const aliases = facts.aliases.get(first);
    if (aliases !== undefined) {
      return [
        ...new Set(aliases.map((alias) => [alias, ...rest].join("::"))),
        ...(rest.length === 0 ? [] : [plain]),
      ];
    }
    return [
      plain,
      ...(rest.length > 0 || globs.length === 0 || facts.bound(first)
        ? []
        : globs.map((glob) => `${glob}::${plain}`)),
    ];
  };
  // Calls in a chain already read whole: `file.persist(a).persist(b)`.
  const read = new Set<number>();
  const keeps = text.includes("tempfile");
  return descendants(
    root,
    (node) =>
      /^(?:line_comment|block_comment|(?:inner_)?attribute_item)$/u.test(
        node.type,
      ) || isTestOnly(node),
  ).flatMap((node): string[] => {
    if (node.type === "string_literal" || node.type === "raw_string_literal") {
      const string = /"([\s\S]*)"/u.exec(node.text)?.[1] ?? "";
      return STARTUP.test(string) ? [collapsed(node.text)] : [];
    } else if (node.type === "token_tree") {
      return node.parent?.type === "token_tree"
        ? []
        : [...node.text.matchAll(RUST_TOKENS)].map(([name]) => collapsed(name));
    } else if (node.type === "use_declaration") {
      // `pub use std::fs;`: other modules write through this one's name.
      return /^pub\b[^;]*\b(?:fs|libc|OpenOptions)\b/u.test(node.text)
        ? [collapsed(node.text)]
        : [];
    } else if (node.type === "call_expression") {
      const called = node.childForFieldName("function");
      const method =
        called?.type === "field_expression"
          ? (called.childForFieldName("field")?.text ?? "")
          : "";
      const keepsFile =
        /^persist(?:_noclobber)?$/u.test(method) ||
        (method === "keep" && keeps && argumentsOf(node).length === 0);
      if (!keepsFile || read.has(node.id)) {
        return [];
      }
      // tempfile's: the file it made, moved to the path given or left there.
      let inner: Node | null = node;
      while (inner !== null) {
        read.add(inner.id);
        inner =
          inner.childForFieldName("function") ??
          inner.childForFieldName("value") ??
          (inner.type === "try_expression"
            ? (inner.namedChildren[0] ?? null)
            : null);
      }
      return [collapsed(node.text)];
    } else if (
      node.type !== "scoped_identifier" &&
      node.type !== "identifier"
    ) {
      return [];
    }
    const parent = node.parent;
    if (
      parent !== null &&
      /^(?:scoped_identifier|scoped_use_list|use_list|use_declaration|use_as_clause)$/u.test(
        parent.type,
      )
    ) {
      return [];
    }
    const paths = named(node.text).filter(
      (path) => RUST_WRITES.test(path) || RUST_HELPERS.test(path),
    );
    if (paths.length === 0) {
      return [];
    }
    const call = parent?.type === "generic_function" ? parent.parent : parent;
    if (
      call?.type !== "call_expression" ||
      call.childForFieldName("function")?.id !==
        (parent?.type === "generic_function" ? parent.id : node.id)
    ) {
      // Handed on: `.map(fs::write)`.
      return [collapsed(node.text)];
    }
    if (paths.some((path) => /::(?:new|default|options)$/u.test(path))) {
      const chain = chainOf(call).text;
      // Options kept for later (`let mut options = …`) may write yet.
      return ONLY_READS.test(chain) && /\.\s*open\s*\(/u.test(chain)
        ? []
        : [collapsed(chain)];
    }
    const args = argumentsOf(call).map((each) => each.text);
    if (
      paths.every((path) => /::open(?:at)?(?:64)?$/u.test(path)) &&
      !/O_(?:WRONLY|RDWR|CREAT|TMPFILE)|OFlags::(?:WRONLY|RDWR|CREATE)/u.test(
        args.join(),
      ) &&
      /O_|OFlags/u.test(args.join())
    ) {
      return [];
    }
    // What it writes isn't where: only a copy or a link names two paths.
    const places = paths.some((path) => /::(?:write|create\w*)$/u.test(path))
      ? 1
      : 2;
    return [collapsed(`${node.text}(${args.slice(0, places).join(", ")})`)];
  });
};

/** The method chain `call` starts, whole. */
const chainOf = (call: Node): Node => {
  let outer = call;
  while (
    outer.parent !== null &&
    /^(?:field|call|try|await)_expression$/u.test(outer.parent.type) &&
    outer.parent.namedChildren[0]?.id === outer.id
  ) {
    outer = outer.parent;
  }
  return outer;
};

/** The names only a file write has, on any object. */
const SCRIPT_WRITES =
  /^(?:(?:writeFile|appendFile|copyFile)(?:Sync)?|createWriteStream|WriteStream)$/u;
/** The names one has in `node:fs`, but others have too. */
const FS_WRITES = /^(?:open|cp|rename|link|symlink)(?:Sync)?$/u;
const FS = /^(?:node:)?fs(?:\/promises)?$/u;
/** Code only tests or a build runs, which shipped code must not load. */
const BUILD_ONLY = /(?:^|\/)codegen\/|\.node-test\.[a-z]+$|\.node-test$/u;
/** What a script's types are under: they run nothing. */
const TYPES =
  /^TS(?:InterfaceDeclaration|TypeAliasDeclaration|TypeAnnotation|TypeParameter\w*|DeclareFunction|ClassImplements)$/u;

type Json = Readonly<Record<string, unknown>>;
const isNode = (value: unknown): value is Json & { readonly type: string } =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Json).type === "string";

/** `node` without what only its type changes: `x!`, `(x as T)`, `x?.y`. */
const bare = (node: unknown): unknown =>
  isNode(node) &&
  /^(?:TS(?:NonNull|As|Satisfies)Expression|TSTypeAssertion|ParenthesizedExpression|ChainExpression|AwaitExpression)$/u.test(
    node.type,
  )
    ? bare(node.expression ?? node.argument)
    : node;

/** The name `node` reads or calls by: an identifier's, or a member's last. */
const nameOf = (wrapped: unknown): string | undefined => {
  const node = bare(wrapped);
  if (!isNode(node)) {
    return undefined;
  } else if (node.type === "Identifier") {
    return String(node.name);
  } else if (node.type === "Literal") {
    return String(node.value);
  } else if (node.type === "MemberExpression") {
    const property = node.property;
    return node.computed === true &&
      isNode(property) &&
      property.type !== "Literal"
      ? undefined
      : nameOf(property);
  } else {
    return undefined;
  }
};

/** Whether `node` loads `node:fs`: `require("fs")`, `import("node:fs")`. */
const loadsFs = (node: Json): boolean => {
  const module = bare(moduleOf(node));
  return isNode(module) && FS.test(String(module.value));
};

/** The module `node` loads, if it is a call or an `import x = …` that does. */
const moduleOf = (node: Json): unknown => {
  if (node.type === "ImportExpression") {
    return node.source;
  } else if (node.type === "TSExternalModuleReference") {
    return node.expression;
  } else if (
    node.type === "CallExpression" &&
    /^(?:require|getBuiltinModule)$/u.test(nameOf(node.callee) ?? "")
  ) {
    return (node.arguments as readonly unknown[])[0];
  } else {
    return undefined;
  }
};

const scriptWrites = (path: string, text: string): string[] => {
  const { program } = parseSync(path, text);
  const source = (node: Json) =>
    collapsed(text.slice(Number(node.start), Number(node.end)));
  const found: string[] = [];
  // Local names that hold `node:fs`, one of its writes, the desktop's files
  // or Bun, or a `Bun.file`.
  const modules = new Set(["fs", "fsp", "promises"]);
  const writes = new Set<string>();
  const stores = new Set(["Bun", "files"]);
  const bunFiles = new Set<string>();
  const bunFileMakers = new Set<string>();
  // The names this file itself brought `node:fs` in by.
  const loaded = new Set<string>();

  /** Whether `wrapped` is `node:fs`, or its `promises`, itself. */
  const holdsFs = (wrapped: unknown, names = modules): boolean => {
    const node = bare(wrapped);
    return (
      isNode(node) &&
      (loadsFs(node) ||
        (node.type === "Identifier" && names.has(nameOf(node) ?? "")) ||
        (node.type === "MemberExpression" &&
          /^(?:promises|default)$/u.test(nameOf(node) ?? "") &&
          holdsFs(node.object, names)))
    );
  };

  /** Notes what `target`, bound to `value`, holds. */
  const bind = (target: unknown, wrapped: unknown): void => {
    const value = bare(wrapped);
    if (!isNode(target) || !isNode(value)) {
      return;
    }
    const from = nameOf(value) ?? "";
    const isFs = holdsFs(value);
    if (target.type === "Identifier") {
      const local = String(target.name);
      if (isFs) {
        modules.add(local);
        loaded.add(local);
      } else if (stores.has(from)) {
        stores.add(local);
      } else if (value.type === "CallExpression" && isBunFile(value)) {
        bunFiles.add(local);
      }
    } else if (target.type === "ObjectPattern") {
      for (const each of target.properties as readonly Json[]) {
        const key = nameOf(each.key) ?? "";
        const local = nameOf(each.value);
        const inner = each.value;
        if (isNode(inner) && inner.type === "ObjectPattern") {
          // `const { files: { write } } = domicile`: by its key, as a name is.
          bind(inner, isFs ? value : each.key);
        } else if (stores.has(from) && key === "file" && local !== undefined) {
          bunFileMakers.add(local);
        }
        if (local === undefined) {
          continue;
        }
        if (isFs ? FS_WRITES.test(key) : stores.has(from) && key === "write") {
          writes.add(local);
        } else if (key === "files") {
          stores.add(local);
        } else if (isFs && key === "promises") {
          modules.add(local);
        }
      }
    }
  };
  const isBunFile = (node: Json): boolean => {
    const callee = bare(node.callee);
    return (
      isNode(callee) &&
      (callee.type === "MemberExpression"
        ? nameOf(callee) === "file" && stores.has(nameOf(callee.object) ?? "")
        : bunFileMakers.has(nameOf(callee) ?? ""))
    );
  };

  /** Whether `node`, a name or a member, is a function that writes a file. */
  const isWrite = (node: unknown): boolean => {
    const name = nameOf(node);
    if (!isNode(node) || node.type === "Literal") {
      return false;
    } else if (node.type !== "MemberExpression") {
      return (
        name !== undefined && (SCRIPT_WRITES.test(name) || writes.has(name))
      );
    }
    const object = bare(node.object);
    const holder = nameOf(object) ?? "";
    const isFs = modules.has(holder) || holdsFs(object);
    if (name === undefined) {
      // `fs[key]`, by a name the line doesn't show.
      return isFs && holder !== "promises";
    }
    return (
      SCRIPT_WRITES.test(name) ||
      (isFs && FS_WRITES.test(name)) ||
      (name === "write" && stores.has(holder)) ||
      // `import("node:fs").then((fs) => …)`: whatever it is named there.
      (name === "then" && isNode(object) && loadsFs(object)) ||
      (/^writer?$/u.test(name) &&
        (bunFiles.has(holder) ||
          (isNode(object) &&
            object.type === "CallExpression" &&
            isBunFile(object))))
    );
  };

  const imports = (node: Json): void => {
    const module = String((node.source as Json).value);
    if (BUILD_ONLY.test(module)) {
      found.push(source(node));
    }
    for (const each of node.specifiers as readonly Json[]) {
      const imported = nameOf(each.imported) ?? "";
      const local = nameOf(each.local) ?? "";
      if (FS.test(module)) {
        if (each.type !== "ImportSpecifier" || imported === "promises") {
          modules.add(local);
          loaded.add(local);
        } else if (FS_WRITES.test(imported) || SCRIPT_WRITES.test(imported)) {
          writes.add(local);
        }
      } else if (module === "bun") {
        if (each.type !== "ImportSpecifier") {
          stores.add(local);
        } else if (imported === "write") {
          writes.add(local);
        } else if (imported === "file") {
          bunFileMakers.add(local);
        }
      }
    }
  };

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const each of node) {
        walk(each);
      }
      return;
    } else if (!isNode(node) || TYPES.test(node.type)) {
      return;
    }
    switch (node.type) {
      case "ImportDeclaration":
        imports(node);
        return;
      case "ExportAllDeclaration":
      case "ExportNamedDeclaration": {
        const from = node.source;
        if (isNode(from)) {
          // `export { rename } from "node:fs"`, which others import as ours.
          if (/^(?:node:)?fs(?:\/promises)?$|^bun$/u.test(String(from.value))) {
            found.push(source(node));
          }
          return;
        }
        walk(node.declaration);
        for (const each of (node.specifiers ?? []) as readonly Json[]) {
          walk(each.local);
        }
        return;
      }
      case "VariableDeclarator":
        bind(node.id, node.init);
        if (isNode(node.id) && node.id.type !== "Identifier") {
          walk(node.id);
        }
        // The module itself is followed under the names it is given.
        if (!holdsFs(node.init)) {
          walk(node.init);
        }
        return;
      case "TSImportEqualsDeclaration":
        bind(node.id, node.moduleReference);
        return;
      case "CallExpression": {
        const callee = bare(node.callee);
        if (loadsFs(node)) {
          // `run(require("node:fs"))`.
          found.push(source(node));
          return;
        }
        const args = node.arguments as readonly Json[];
        if (isNode(callee) && isWrite(callee)) {
          const name = nameOf(callee) ?? "";
          if (!(/^open(?:Sync)?$/u.test(name) && onlyReads(args, source))) {
            // What it writes isn't where: only a move or a link names two.
            const places = /^(?:write|append|create)/u.test(name) ? 1 : 2;
            found.push(
              `${source(callee)}(${args.slice(0, places).map(source).join(", ")})`,
            );
          }
          walk(args);
          if (!holdsFs(callee.object, loaded)) {
            walk(callee.object);
          }
          return;
        }
        break;
      }
      case "Identifier":
      case "ImportExpression":
      case "MemberExpression":
        if (isWrite(node) || holdsFs(node, loaded)) {
          // Handed on: `const save = fs.writeFile`, `promisify(rename)`.
          found.push(source(node));
          if (!holdsFs(node.object, loaded)) {
            walk(node.object);
          }
          return;
        }
        break;
      case "Literal":
      case "TemplateElement": {
        const value =
          node.type === "Literal" ? node.value : (node.value as Json).cooked;
        if (typeof value === "string" && STARTUP.test(value)) {
          found.push(source(node));
        }
        return;
      }
      case "MethodDefinition":
      case "Property":
      case "PropertyDefinition":
        if (node.computed !== true) {
          const name = nameOf(node.key) ?? "";
          const value = node.value;
          if (
            SCRIPT_WRITES.test(name) &&
            isNode(value) &&
            value.type === "Identifier" &&
            nameOf(value) !== name
          ) {
            // `const { writeFile: save } = calls`.
            found.push(`${name}: ${source(value)}`);
          }
          walk(value);
          return;
        }
        break;
      default:
    }
    for (const [key, value] of Object.entries(node)) {
      // A member's own name is read with its object, above.
      const isName =
        node.type === "MemberExpression" &&
        key === "property" &&
        node.computed !== true;
      // `fs.readFile(p)` reads the module's name, and hands nothing on.
      const isHolder =
        node.type === "MemberExpression" &&
        key === "object" &&
        holdsFs(value, loaded);
      if (
        !isName &&
        !isHolder &&
        key !== "typeAnnotation" &&
        key !== "typeArguments"
      ) {
        walk(value);
      }
    }
  };
  // Twice: a function may use a name its file binds further down.
  walk(program);
  found.length = 0;
  walk(program);
  return found;
};

/** Whether an `open`'s flags (`args`' second) plainly only read. */
const onlyReads = (
  args: readonly Json[],
  source: (node: Json) => string,
): boolean => {
  const flags = args[1];
  return (
    flags === undefined ||
    /^(?:["']rs?["']|(?!.*O_(?:WRONLY|RDWR|CREAT|TRUNC|APPEND))[^"'`]*\bO_.*)$/u.test(
      source(flags),
    )
  );
};
