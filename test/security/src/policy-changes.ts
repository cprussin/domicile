/**
 * A package policy change as `approve` shows it: one sentence for each entry
 * added, removed or changed, with its why and what to check, instead of the
 * JSON diff. Every key of a policy has a describer here, or says it isn't a
 * security matter, so a new kind of policy entry can't be added without
 * saying how an approver reads it.
 */
import { z } from "zod";

import type { AddedLine } from "./added-line";
import type { List } from "./capabilities";
import { COMPUTED, inPackage, packageOf, usesOf } from "./capabilities";
import type { ChangedContent } from "./changed-content";
import { endpointsIn as endpointsOnLine } from "./endpoints";
import { PACKAGE_POLICY } from "./policy-file";

type PackagePolicy = z.infer<typeof PACKAGE_POLICY>;

/** What this reads of a package.json: its policy, if it has one. */
const MANIFEST = z.object({ policy: PACKAGE_POLICY.optional() });

/** One entry of a package's policy, added, removed or changed. */
export type PolicyChange = {
  /** The policy key the entry is under, such as `env`. */
  readonly key: string;
  readonly op: "added" | "removed" | "changed";
  /** What the package may now do, or no longer does, as a sentence. */
  readonly title: string;
  /** The entry itself, when the title doesn't name it: an address. */
  readonly entry?: string;
  /** Why the package needs it, now. */
  readonly why?: string;
  /** Why it needed it, before. */
  readonly was?: string;
  /** What an approver checks before signing. */
  readonly check?: string;
  /** Lines the change adds that use it: `path:line  text`. */
  readonly where?: readonly string[];
};

/** Each changed package's policy changes. */
export type PackagePolicyChanges = {
  /** The package's root, `.` for the repository's. */
  readonly root: string;
  readonly path: string;
  readonly changes: readonly PolicyChange[];
};

type Context = { readonly root: string; readonly added: readonly AddedLine[] };

/** Reads one key's changes between a package's policy before and after. */
type Describer = (
  before: PackagePolicy,
  after: PackagePolicy,
  context: Context,
) => PolicyChange[];

const KIND_TITLES: Readonly<Record<string, string>> = {
  "": "Names an address, whose kind nobody has picked yet",
  "build-only": "Reaches an address only while building",
  fetched: "May fetch, in the background",
  "not-fetched": "Names an address it never fetches",
  opened: "May open as a page",
};

const KIND_CHECKS: Readonly<Record<string, string>> = {
  "": "The tree test refuses an endpoint without a kind: pick one.",
  "build-only": "Is it reached only while building, never by a desktop?",
  fetched:
    "Is it the desktop's own request, to a host you trust, and is the address fixed, with nothing a user or page controls in it?",
  "not-fetched": "Is it only text, never requested?",
  opened: "Is it only ever handed to Domicile's open path?",
};

/** Where `added` lines of the package use something, as `path:line  text`. */
const whereIn = (
  { added, root }: Context,
  uses: (line: AddedLine) => boolean,
): string[] => {
  const roots = root === "." ? [] : [root];
  return added
    .filter(
      (line) =>
        (root === "." || packageOf(line.path, roots) === root) && uses(line),
    )
    .map(
      ({ line, number, path }) =>
        `${path}${number === undefined ? "" : `:${number}`}  ${line.trim()}`,
    );
};

/** Each key added, removed or changed between two records. */
const keyed = <T>(
  before: Readonly<Record<string, T>> | undefined,
  after: Readonly<Record<string, T>> | undefined,
): { key: string; was?: T; is?: T }[] =>
  [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
    .sort()
    .flatMap((key) => {
      const was = before?.[key];
      const is = after?.[key];
      return JSON.stringify(was) === JSON.stringify(is)
        ? []
        : [
            {
              key,
              ...(was === undefined ? {} : { was }),
              ...(is === undefined ? {} : { is }),
            },
          ];
    });

/** How a list's entries read: named, and named at run time, by file. */
const LIST_TITLES: Readonly<
  Record<
    List,
    {
      readonly may: (entry: string) => string;
      readonly not: (entry: string) => string;
      readonly check: string;
    }
  >
> = {
  env: {
    check:
      "Is the why true, and does the package need this variable? A secret in it must go nowhere it doesn't have to.",
    may: (entry) =>
      entry === COMPUTED
        ? "May read environment variables it names at run time"
        : `May read the environment variable ${entry}`,
    not: (entry) =>
      entry === COMPUTED
        ? "No longer reads environment variables it names at run time"
        : `No longer reads the environment variable ${entry}`,
  },
  eval: {
    check:
      "Find what string it runs and where it comes from. It must never come from the network, a page, a file or user input.",
    may: () => "May run code from a string",
    not: () => "No longer runs this code from a string",
  },
  globals: {
    check:
      "Which globals can the computed name be? None of them may reach the network, programs or the environment.",
    may: () => "May reach a global by a computed name",
    not: () => "No longer reaches this global by a computed name",
  },
  programs: {
    check:
      "Is the why true, and does the package need to start it? Check what it is given: nothing a page or the network controls may reach its arguments unchecked.",
    may: (entry) =>
      entry === COMPUTED
        ? "May start programs it names at run time"
        : `May start the program ${entry}`,
    not: (entry) =>
      entry === COMPUTED
        ? "No longer starts programs it names at run time"
        : `No longer starts the program ${entry}`,
  },
};

const filesOf = (files: Readonly<Record<string, number>> | undefined) =>
  Object.entries(files ?? {})
    .map(([file, count]) => `${file} (${count})`)
    .join(", ");

/** A list's changes: each entry added, removed, or given a new why or files. */
const list =
  (key: List): Describer =>
  (before, after, context) =>
    keyed(before[key], after[key]).flatMap(
      ({ is, key: entry, was }): PolicyChange[] => {
        const titles = LIST_TITLES[key];
        // An eval or globals entry is its line, which the title can't hold.
        const shownEntry = key === "eval" || key === "globals" ? { entry } : {};
        if (was === undefined && is !== undefined) {
          return [
            {
              ...shownEntry,
              check: titles.check,
              key,
              op: "added",
              title: `${titles.may(entry)}${is.files === undefined ? "" : `, in ${filesOf(is.files)}`}`,
              where: whereIn(context, ({ line, path }) =>
                usesOf(path, line).some(
                  (use) => use.key === key && use.entry === entry,
                ),
              ),
              why: is.why,
            },
          ];
        } else if (is === undefined && was !== undefined) {
          return [
            {
              ...shownEntry,
              key,
              op: "removed",
              title: titles.not(entry),
              was: was.why,
            },
          ];
        } else if (was !== undefined && is !== undefined) {
          return [
            ...(was.why === is.why
              ? []
              : [
                  {
                    ...shownEntry,
                    check: "Is the new why true?",
                    key,
                    op: "changed" as const,
                    title: `${titles.may(entry)}, for a new reason`,
                    was: was.why,
                    why: is.why,
                  },
                ]),
            ...(JSON.stringify(was.files) === JSON.stringify(is.files)
              ? []
              : [
                  {
                    ...shownEntry,
                    check: `Read each new use in these files. ${titles.check}`,
                    key,
                    op: "changed" as const,
                    title: `${titles.may(entry)}: which files, and how often, changed`,
                    was: filesOf(was.files),
                    where: whereIn(
                      context,
                      ({ line, path }) =>
                        is.files?.[inPackage(path, context.root)] !==
                          undefined &&
                        usesOf(path, line).some(
                          (use) => use.key === key && use.entry === entry,
                        ),
                    ),
                    why: filesOf(is.files),
                  },
                ]),
          ];
        } else {
          return [];
        }
      },
    );

const network: Describer = (before, after, context) => {
  const was = before.network;
  const is = after.network;
  if (was === is) {
    return [];
  } else if (was === undefined) {
    return [
      {
        check:
          "Is the why true, and does the package need the network? Each address it names is listed under endpoints.",
        key: "network",
        op: "added",
        title: "May use the network",
        where: whereIn(context, ({ line, path }) =>
          usesOf(path, line).some((use) => use.key === "network"),
        ),
        why: is ?? "",
      },
    ];
  } else if (is === undefined) {
    return [
      {
        key: "network",
        op: "removed",
        title: "No longer uses the network",
        was,
      },
    ];
  } else {
    return [
      {
        check: "Is the new why true?",
        key: "network",
        op: "changed",
        title: "May use the network, for a new reason",
        was,
        why: is,
      },
    ];
  }
};

const endpoints: Describer = (before, after, context) =>
  keyed(before.endpoints, after.endpoints).flatMap(
    ({ is, key, was }): PolicyChange[] => {
      const base = { entry: key, key: "endpoints" };
      if (was === undefined && is !== undefined) {
        return [
          {
            ...base,
            check: KIND_CHECKS[is.kind] ?? "",
            op: "added",
            title: KIND_TITLES[is.kind] ?? is.kind,
            where: whereIn(context, ({ line, path }) =>
              endpointsOnLine(path, line).includes(key),
            ),
            why: is.why,
          },
        ];
      } else if (is === undefined && was !== undefined) {
        return [
          {
            ...base,
            op: "removed",
            title: `No longer names this address (was: ${(KIND_TITLES[was.kind] ?? was.kind).toLowerCase()})`,
            was: was.why,
          },
        ];
      } else if (was !== undefined && is !== undefined) {
        const changes: PolicyChange[] = [];
        if (was.kind !== is.kind) {
          changes.push({
            ...base,
            check: `Does the new kind say truthfully what the desktop does with it? ${KIND_CHECKS[is.kind] ?? ""}`,
            op: "changed",
            title: `${KIND_TITLES[is.kind] ?? is.kind}, instead of: ${(KIND_TITLES[was.kind] ?? was.kind).toLowerCase()}`,
            was: was.why,
            why: is.why,
          });
        } else if (was.why !== is.why) {
          changes.push({
            ...base,
            check: "Is the new why true?",
            op: "changed",
            title: `${KIND_TITLES[is.kind] ?? is.kind}, for a new reason`,
            was: was.why,
            why: is.why,
          });
        }
        if (JSON.stringify(was.files) !== JSON.stringify(is.files)) {
          changes.push({
            ...base,
            check:
              "The host is built at run time: read each file's new uses of it.",
            op: "changed",
            title: "Which files build this address changed",
            was: filesOf(was.files),
            why: filesOf(is.files),
          });
        }
        return changes;
      } else {
        return [];
      }
    },
  );

const files: Describer = (before, after) =>
  keyed(before.files, after.files).flatMap(
    ({ is, key, was }): PolicyChange[] => {
      const base = { entry: key, key: "files" };
      if (was === undefined && is !== undefined) {
        return [
          {
            ...base,
            check:
              "The gate can't read this file, only its hash: is it what the why says, from where it says?",
            op: "added",
            title: `May hold an unreadable file, sha256 ${is.sha256}`,
            why: is.why,
          },
        ];
      } else if (is === undefined && was !== undefined) {
        return [
          {
            ...base,
            op: "removed",
            title: "No longer holds this unreadable file",
            was: was.why,
          },
        ];
      } else if (was !== undefined && is !== undefined) {
        return [
          was.sha256 === is.sha256
            ? {
                ...base,
                check: "Is the new why true?",
                op: "changed",
                title: "Holds this unreadable file for a new reason",
                was: was.why,
                why: is.why,
              }
            : {
                ...base,
                check:
                  "The file itself changed: is the new one what the why says, from where it says?",
                op: "changed",
                title: `Holds a new version of this unreadable file, sha256 ${is.sha256}`,
                was: was.why,
                why: is.why,
              },
        ];
      } else {
        return [];
      }
    },
  );

/**
 * How each policy key reads, or `undefined` for one that only explains code
 * layout and is no security matter. The type requires every key, so adding one
 * to the schema means saying here how an approver reads it.
 */
const DESCRIBERS: {
  readonly [K in keyof Required<PackagePolicy>]: Describer | undefined;
} = {
  clusterReason: undefined,
  endpoints,
  env: list("env"),
  eval: list("eval"),
  files,
  globals: list("globals"),
  layer: undefined,
  layerExceptions: undefined,
  network,
  programs: list("programs"),
  typeClusterReasons: undefined,
};

/**
 * The policy keys that grant what a package may do, which the gate holds for
 * a signature: every key with a describer. Its layer and cluster keys only
 * say how code is laid out, and change freely.
 */
export const SECURITY_KEYS: readonly string[] = Object.entries(DESCRIBERS)
  .filter(([, describe]) => describe !== undefined)
  .map(([key]) => key);

/**
 * The policy a package.json's text holds, or `{}` for none. One that doesn't
 * parse, or has a key nobody describes, throws: approve shows no report rather
 * than leave a change out.
 */
const policyOf = (path: string, text: string | undefined): PackagePolicy => {
  const parsed = MANIFEST.safeParse(JSON.parse(text ?? "{}"));
  if (!parsed.success) {
    throw new Error(`${path}'s policy doesn't read: ${parsed.error.message}`);
  }
  return parsed.data.policy ?? {};
};

/** The changes to the policy of one package.json, as an approver reads them. */
export const describePolicyChange = (
  root: string,
  content: ChangedContent,
  added: readonly AddedLine[],
): PolicyChange[] => {
  const before = policyOf(content.path, content.before);
  const after = policyOf(content.path, content.after);
  const context = { added, root };
  return Object.values(DESCRIBERS).flatMap((describe) =>
    describe === undefined ? [] : describe(before, after, context),
  );
};

/** Each changed package.json's policy changes, leaving out those with none. */
export const policyChanges = (
  contents: readonly ChangedContent[],
  added: readonly AddedLine[],
): PackagePolicyChanges[] =>
  contents
    .filter(({ path }) => /(?:^|\/)package\.json$/u.test(path))
    .flatMap((content) => {
      const slash = content.path.lastIndexOf("/");
      const root = slash === -1 ? "." : content.path.slice(0, slash);
      const changes = describePolicyChange(root, content, added);
      return changes.length === 0
        ? []
        : [{ changes, path: content.path, root }];
    });
