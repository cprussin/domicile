import type { ChangedContent } from "./changed-content";
import type { ChangedFile } from "./changed-file";
import type { Finding } from "./finding";
import { readPolicyChange, rootOfManifest } from "./policy-changes";
import { GENERATED } from "./unreadable-code";

const SENSITIVE: readonly { readonly glob: Bun.Glob; readonly why: string }[] =
  [
    {
      glob: new Bun.Glob(".github/**"),
      why: "CI runs it with this repository's secrets and on crux.",
    },
    {
      glob: new Bun.Glob(
        "{platform/core/engine/{scripts,tests}/**,test/runner/**/*.sh}",
      ),
      why: "The engine's CI job runs it on crux (applying the patch series, the guards and the release checks, and the test runner's shell its checks source), where the tree, its build cache and later jobs' secrets persist.",
    },
    {
      glob: new Bun.Glob("test/security/**"),
      why: "It is the security gate.",
    },
    {
      glob: new Bun.Glob("tools/auth/**"),
      why: "approve runs it beside your GPG key, and the npm tools with your npm login.",
    },
    {
      glob: new Bun.Glob(
        "{turbo.json,**/turbo.json,bunfig.toml,renovate.json,.gitattributes,.gitmodules,**/.npmrc}",
      ),
      why: "It configures what CI runs, installs or updates.",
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
 * Package.json files whose `scripts` CI runs on crux: the engine's
 * `test:engine`, run by the engine job.
 */
const HELD_SCRIPTS = new Set(["platform/core/engine/package.json"]);

/**
 * The `scripts` of package.json `text`, as text to compare; one that doesn't
 * parse reads as its own text, so any change to it differs.
 */
const scriptsOf = (text: string | undefined): string | undefined => {
  if (text === undefined) {
    return undefined;
  }
  try {
    return JSON.stringify(JSON.parse(text).scripts ?? null);
  } catch {
    return text;
  }
};

/** Flags a change to the `scripts` of a package.json in `HELD_SCRIPTS`. */
const scriptsFindings = (contents: readonly ChangedContent[]): Finding[] =>
  contents
    .filter(
      ({ after, before, path }) =>
        HELD_SCRIPTS.has(path) && scriptsOf(before) !== scriptsOf(after),
    )
    .map(({ path }) => ({
      path,
      rule: "sensitive-path",
      subject: "scripts",
      why: "The engine's CI job runs its scripts on crux.",
    }));

/**
 * Flags each changed package.json whose policy grants something new: an entry
 * added, or one whose terms or why changed. An entry only removed narrows
 * what the package may do, so it goes through. Its other keys are left to the
 * other rules, and its layout keys are no security matter. One whose policy
 * doesn't read is held whole.
 */
export const policyFindings = (
  contents: readonly ChangedContent[],
): Finding[] => [...scriptsFindings(contents), ...grantFindings(contents)];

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
