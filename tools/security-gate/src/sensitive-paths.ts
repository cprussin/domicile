import type { ChangedContent } from "./changed-content";
import type { ChangedFile } from "./changed-file";
import type { Finding } from "./finding";
import { hasDuplicateKey } from "./json-keys";
import { readPolicyChange, rootOfManifest } from "./policy-changes";
import { GENERATED } from "./unreadable-code";
import { CPP, GN, RUST, SCRIPT } from "./use";

/**
 * What the engine's overlay (`platform/core/engine/src/`, which
 * `scripts/apply.sh` copies over Chromium's tree) may hold without a hold:
 * code a reader parses (C-family, Rust, GN, scripts), and interface
 * definitions the bindings generators read by a fixed grammar. Any other file
 * there (a siso `.star`, a grit `.grd`, a WebUI `.html`, a generator's
 * template or data, assembly or an object file) is read by a Chromium tool
 * the gate doesn't read, and can run code at build time or land in the
 * engine.
 */
const overlayRead = (path: string): boolean =>
  // C and C++ by any case, as the compiler takes them; the rest only by the
  // exact names their readers match, since a Rust or GN file under another
  // case still builds (`include!("x.RS")`) but goes unread. An include
  // file or preprocessed output is held too: NASM and other tools read
  // `.inc`, `.def` and `.i` files as their own languages.
  (CPP.test(path) && !/\.(?:inc|def|i|ii|mi|mii)$/iu.test(path)) ||
  new RegExp(
    `${RUST.source}|${GN.source}|${SCRIPT.source}|\\.(?:idl|mojom)$|/(?:README\\.chromium|LICENSE)$`,
    "u",
  ).test(path);

const SENSITIVE: readonly {
  readonly glob: { readonly match: (path: string) => boolean };
  readonly why: string;
}[] = [
  {
    glob: new Bun.Glob(".github/**"),
    why: "CI runs it with this repository's secrets and on crux.",
  },
  {
    glob: new Bun.Glob(
      "{platform/core/engine/{scripts,tests}/**,{test,tools/testing}/runner/**/*.sh}",
    ),
    why: "The engine's CI job runs it on crux (applying the patch series, the guards and the release checks, and the test runner's shell its checks source), where the tree, its build cache and later jobs' secrets persist.",
  },
  {
    glob: new Bun.Glob("{test/security,tools/security-gate}/**"),
    why: "It is the security gate.",
  },
  {
    glob: new Bun.Glob("platform/core/engine/src/**/*.py"),
    why: "A Python file in the engine's tree, which an action runs (or imports beside the script it runs: Python looks in the script's own directory first) on crux at build time, and whose output is compiled into the engine.",
  },
  {
    glob: {
      match: (path) =>
        path.startsWith("platform/core/engine/src/") && !overlayRead(path),
    },
    why: "A file in the engine's tree that no reader here parses, which replaces Chromium's own copy and is read by a Chromium tool (a code generator's template or data, a grit or siso file, WebUI markup) or the compiler and linker (assembly, an object file, a linker script), where it can run code at build time or land in the engine.",
  },
  {
    glob: new Bun.Glob("platform/sdk/core/src/policy-schema.ts"),
    why: "It is the policy schema the security gate parses every package's policy with.",
  },
  {
    glob: new Bun.Glob("platform/core/sandbox/src/builtin-modules.ts"),
    why: "It lists which built-in modules the security gate reads as reaching nothing, or the network.",
  },
  {
    glob: new Bun.Glob(
      "platform/{app-runtimes/electron/src/{host-hand-offs,main,utility-process-child,uncaught-errors,module-hooks,electron/process},core/sandbox/src/{host-globals,run-graph,endowments}}.ts",
    ),
    why: "The only files the gate lets hand host power on (the Electron host's host-hand-offs.ts, the sandbox's host-globals.ts), the only ones it lets import them (main.ts, utility-process-child.ts, run-graph.ts), or one they hand that power to: uncaught-errors.ts gets process, module-hooks.ts node:module, electron/process.ts the members written onto process (its methods run with process as this), run-graph.ts and endowments.ts the host's globals for the compartments. A change here can pass that power on with no policy entry the gate reads.",
  },
  {
    glob: new Bun.Glob(
      "{tsconfig*.json,**/tsconfig*.json,jsconfig*.json,**/jsconfig*.json}",
    ),
    why: "Bun resolves imports by its `paths` and `baseUrl`, and by those of the file it `extends`: an alias there can name a hand-off of host power (HOST_EXPOSERS) by a name the gate's import rule doesn't know.",
  },
  {
    glob: new Bun.Glob("tools/auth/**"),
    why: "approve runs it beside your GPG key, and the npm tools with your npm login.",
  },
  {
    glob: new Bun.Glob(
      "{turbo.json,**/turbo.json,turbo.jsonc,**/turbo.jsonc,bunfig.toml,**/bunfig.toml,renovate.json,.gitattributes,**/.gitattributes,.gitmodules,**/.npmrc,.env*,**/.env*}",
    ),
    why: "It configures what CI runs, installs or updates. An .env file can point bun install at another registry.",
  },
  {
    // The flake also names the binary caches and their keys, and its
    // nixpkgs overlay builds the bun `approve` runs.
    glob: new Bun.Glob("{flake.nix,distro/nix/bun.nix,tools/npm-claim/**}"),
    why: "It builds or is a tool you run with your GPG key or npm login (`approve`, `npm-claim`, `npm-trust-env`), or names whose binaries `nix run` trusts.",
  },
  {
    glob: new Bun.Glob("{.cargo/**,**/.cargo/**}"),
    why: "Cargo reads it when CI builds on crux: a rustc-wrapper, linker, runner or [env] there runs or steers any program.",
  },
  ...GENERATED.map(({ check }) => ({
    glob: new Bun.Glob(check),
    why: "It proves a generated file, which the gate does not read, is what its source generates.",
  })),
];

// A package's policy is the `policy` key of its package.json.
const POLICY = new Bun.Glob("{package.json,**/package.json}");

/** Whether `path` is a package.json, whose policy {@link policyFindings} reads. */
export const isPolicyFile = (path: string): boolean => POLICY.match(path);

/**
 * Keys of any package.json that choose what runs: `scripts`, which turbo runs
 * as tasks across the workspace graph (the shell guard builds ~40 workspaces
 * on crux), and `bin` and `directories`, which put a workspace's programs on
 * the `PATH` of every script that depends on it, ahead of the system's
 * (`mktemp` in a check, say).
 */
const HELD_KEYS = ["scripts", "bin", "directories"] as const;

/**
 * More keys held in the engine's package.json: the packages whose programs
 * its dependencies put on `test:engine`'s `PATH`.
 */
const HELD_KEYS_OF: ReadonlyMap<string, readonly string[]> = new Map([
  [
    "platform/core/engine/package.json",
    [
      "dependencies",
      "devDependencies",
      "optionalDependencies",
      "peerDependencies",
    ],
  ],
]);

/**
 * The value of each of `keys` in package.json `text`, as text to compare.
 * Text that isn't strict JSON, or that has a key twice in one object (bun
 * reads the first, `JSON.parse` the last), reads as its own text, so any
 * change to it differs.
 */
const heldOf = (text: string | undefined, keys: readonly string[]): string => {
  if (text === undefined) {
    // No file has none of them: a new package without them adds nothing.
    return JSON.stringify(keys.map(() => null));
  }
  try {
    if (hasDuplicateKey(text)) {
      return text;
    }
    const json = JSON.parse(text);
    return JSON.stringify(keys.map((key) => json?.[key] ?? null));
  } catch {
    return text;
  }
};

/**
 * Keys of any package.json that alias an import: `imports` (`#h`, which may
 * name any package's file), and the entry points and `exports`, which may
 * name a hand-off of host power (HOST_EXPOSERS) under another path, also
 * from a package.json in a folder no workspace lists (`import "./h"`). The
 * gate's import rule knows a hand-off only by its own file name.
 */
const ALIAS_KEYS = ["browser", "exports", "imports", "main", "module"] as const;

/**
 * Flags a change to how a package.json aliases an import: its `ALIAS_KEYS`.
 * One that doesn't read is held already, for what it runs.
 */
const aliasFindings = (contents: readonly ChangedContent[]): Finding[] =>
  contents
    .filter(({ path }) => isPolicyFile(path))
    .flatMap(({ after, before, path }) => {
      const reads = (text: string | undefined) => heldOf(text, []) === "[]";
      return !reads(before) ||
        !reads(after) ||
        heldOf(before, ALIAS_KEYS) === heldOf(after, ALIAS_KEYS)
        ? []
        : [
            {
              path,
              rule: "sensitive-path",
              subject: JSON.stringify(ALIAS_KEYS),
              why: "It changes what an import resolves to, which can name a hand-off of host power by a path the gate's import rule doesn't know.",
            },
          ];
    });

/**
 * Flags a change to what a package.json runs: its `HELD_KEYS`, and for the
 * engine's, its scripts and dependencies. A package.json that doesn't read as
 * strict JSON with each key once is held on any change.
 */
const scriptsFindings = (contents: readonly ChangedContent[]): Finding[] =>
  contents
    .filter(({ path }) => isPolicyFile(path))
    .flatMap(({ after, before, path }) => {
      const keys = [...HELD_KEYS, ...(HELD_KEYS_OF.get(path) ?? [])];
      return heldOf(before, keys) === heldOf(after, keys)
        ? []
        : [
            {
              path,
              rule: "sensitive-path",
              subject: JSON.stringify(keys),
              why: "It changes what CI runs on crux: a package's scripts or programs on the PATH, or the engine's dependencies (or it has a key twice, which bun and the gate read differently).",
            },
          ];
    });

/**
 * Flags each changed package.json that changes what it runs or how an import
 * resolves, or whose policy grants something new: an entry added, or one
 * whose terms or why changed. An entry only removed narrows what the package
 * may do, so it goes through. Its other keys are left to the other rules, and
 * its layout keys are no security matter. One whose policy doesn't read is
 * held whole.
 */
export const policyFindings = (
  contents: readonly ChangedContent[],
): Finding[] => [
  ...scriptsFindings(contents),
  ...aliasFindings(contents),
  ...grantFindings(contents),
];

/** Flags each changed package.json whose policy grants something new. */
const grantFindings = (contents: readonly ChangedContent[]): Finding[] =>
  contents
    .filter(({ path }) => isPolicyFile(path))
    .flatMap((content): Finding[] => {
      const read = readPolicyChange(rootOfManifest(content.path), content, []);
      if ("error" in read) {
        return [
          {
            path: content.path,
            rule: "sensitive-path",
            why: "Its policy doesn't read, so the gate can't tell what it grants.",
          },
        ];
      }
      // What each grant says, without where it's used or what to check, so an
      // approval of it outlasts edits to the code and to the rest of the file.
      const grants = read.changes
        // A removal or a narrowing grants nothing new.
        .filter(({ narrows, op }) => op !== "removed" && narrows !== true)
        .map(({ entry, key, op, title, was, why }) => ({
          entry,
          key,
          op,
          title,
          was,
          why,
        }));
      return grants.length === 0
        ? []
        : [
            {
              path: content.path,
              rule: "sensitive-path",
              subject: JSON.stringify(grants),
              why: "It lets a package use, name or hold something new, which the checks and the engine enforce.",
            },
          ];
    });

/** Flags every changed file, at its old or new path, that CI or the gate is built from. */
export const sensitivePathFindings = (
  files: readonly ChangedFile[],
): Finding[] =>
  files.flatMap((file) =>
    [file.oldPath, file.path]
      .filter((path) => path !== undefined)
      .flatMap((path) =>
        SENSITIVE.filter(({ glob }) => glob.match(path)).map(({ why }) => ({
          path,
          rule: "sensitive-path",
          why,
        })),
      )
      // One finding per file, even when it moved between two sensitive paths.
      .slice(0, 1),
  );
