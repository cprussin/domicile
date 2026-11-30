import type { ChangedContent } from "./changed-content";
import type { ChangedFile } from "./changed-file";
import type { Finding } from "./finding";
import { GENERATED } from "./unreadable-code";

const SENSITIVE: readonly { readonly glob: Bun.Glob; readonly why: string }[] =
  [
    {
      glob: new Bun.Glob(".github/**"),
      why: "CI runs it with this repository's secrets and on crux.",
    },
    {
      glob: new Bun.Glob("test/security/**"),
      why: "It is the security gate.",
    },
    {
      glob: new Bun.Glob(
        "{biome.json,turbo.json,bunfig.toml,renovate.json,.gitattributes,.gitmodules,**/.npmrc,test/architecture/*.json}",
      ),
      why: "It configures the other checks, installs or updates.",
    },
    ...GENERATED.map(({ check }) => ({
      glob: new Bun.Glob(check),
      why: "It proves a generated file, which the gate does not read, is what its source generates.",
    })),
  ];

/**
 * The keys of a package-policy.json that grant or bound what a package may do:
 * what it may use, the addresses it may name, and its layer and the
 * exceptions to it, which keep a package from reaching another's powers. Its
 * cluster reasons only explain code layout, so a change to them alone is not
 * held.
 */
const POLICY_KEYS = [
  "capabilities",
  "endpoints",
  "layer",
  "layerExceptions",
] as const;

const POLICY = new Bun.Glob("**/package-policy.json");

/**
 * The policy keys of a package-policy.json's text, as one comparable string,
 * or `undefined` if it is not a JSON object.
 */
const policyKeysOf = (text: string | undefined): string | undefined => {
  let parsed: unknown;
  try {
    // A file added or removed: its policy against none.
    parsed = JSON.parse(text ?? "{}");
  } catch {
    return undefined;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return undefined;
  }
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(sorted);
    }
    if (value === null || typeof value !== "object") {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, inner]) => [key, sorted(inner)]),
    );
  };
  return JSON.stringify(
    POLICY_KEYS.map((key) => sorted((parsed as Record<string, unknown>)[key])),
  );
};

/** Whether `path` is a package-policy.json, which {@link policyFindings} reads. */
export const isPolicyFile = (path: string): boolean => POLICY.match(path);

/**
 * Flags each changed package-policy.json whose policy keys changed, or that
 * does not parse, at its old and new text.
 */
export const policyFindings = (
  contents: readonly ChangedContent[],
): Finding[] =>
  contents
    .filter(({ path }) => isPolicyFile(path))
    .filter(({ after, before }) => {
      const was = policyKeysOf(before);
      const is = policyKeysOf(after);
      return was === undefined || is === undefined || was !== is;
    })
    .map(({ path }) => ({
      path,
      rule: "sensitive-path",
      why: "It changes a package's policy: what it may use, every address it may name, or its layer, which the checks and the engine enforce.",
    }));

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
