/**
 * A package policy change as `approve` shows it: one sentence for each entry
 * added, removed or changed, with its why and what to check, instead of the
 * JSON diff. Every key of a policy has a describer here, or says it isn't a
 * security matter, so a new kind of policy entry can't be added without
 * saying how an approver reads it.
 */
import type { z } from "zod";

import type { AddedLine } from "./added-line";
import type { Capability } from "./capabilities";
import { capabilitiesOf, packageOf } from "./capabilities";
import type { ChangedContent } from "./changed-content";
import { endpointsIn as endpointsOnLine } from "./endpoints";
import { PACKAGE_POLICY } from "./policy-file";

type PackagePolicy = z.infer<typeof PACKAGE_POLICY>;

/** One entry of a package's policy, added, removed or changed. */
export type PolicyChange = {
  /** The policy key the entry is under, such as `capabilities`. */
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

type Describer<T> = (
  before: T | undefined,
  after: T | undefined,
  context: Context,
) => PolicyChange[];

const CAPABILITY_TITLES: Readonly<
  Record<Capability, { readonly may: string; readonly not: string }>
> = {
  "dynamic-global": {
    may: "May reach globals by a computed name",
    not: "No longer reaches globals by a computed name",
  },
  environment: {
    may: "May read environment variables",
    not: "No longer reads environment variables",
  },
  network: { may: "May use the network", not: "No longer uses the network" },
  process: { may: "May run programs", not: "No longer runs programs" },
};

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

const capabilities: Describer<PackagePolicy["capabilities"]> = (
  before,
  after,
  context,
) =>
  keyed(before, after).map(({ is, key, was }) => {
    const capability = key as Capability;
    const titles = CAPABILITY_TITLES[capability];
    if (was === undefined) {
      return {
        check: "Is the why true, and does the package need it?",
        key: "capabilities",
        op: "added",
        title: `${titles.may} (${capability})`,
        where: whereIn(context, ({ line, path }) =>
          capabilitiesOf(path, line).includes(capability),
        ),
        why: is ?? "",
      };
    } else if (is === undefined) {
      return {
        key: "capabilities",
        op: "removed",
        title: `${titles.not} (${capability})`,
        was,
      };
    } else {
      return {
        check: "Is the new why true?",
        key: "capabilities",
        op: "changed",
        title: `${titles.may} (${capability}), for a new reason`,
        was,
        why: is,
      };
    }
  });

const filesText = (files: Readonly<Record<string, number>> | undefined) =>
  Object.entries(files ?? {})
    .map(([file, count]) => `${file} (${count})`)
    .join(", ");

const endpoints: Describer<PackagePolicy["endpoints"]> = (
  before,
  after,
  context,
) =>
  keyed(before, after).flatMap(({ is, key, was }): PolicyChange[] => {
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
          was: filesText(was.files),
          why: filesText(is.files),
        });
      }
      return changes;
    } else {
      return [];
    }
  });

/**
 * How each policy key reads, or `null` for one that only explains code layout
 * and is no security matter. The type requires every key, so adding one to
 * the schema means saying here how an approver reads it.
 */
const DESCRIBERS: {
  readonly [K in keyof Required<PackagePolicy>]: Describer<
    PackagePolicy[K]
  > | null;
} = {
  capabilities,
  clusterReason: null,
  endpoints,
  layer: null,
  layerExceptions: null,
  typeClusterReasons: null,
};

/**
 * The policy a package.json's text holds, or `{}` for none. One that doesn't
 * parse, or has a key nobody describes, throws: approve shows no report rather
 * than leave a change out.
 */
const policyOf = (path: string, text: string | undefined): PackagePolicy => {
  if (text === undefined) {
    return {};
  }
  const manifest: unknown = JSON.parse(text);
  const policy =
    manifest !== null && typeof manifest === "object" && "policy" in manifest
      ? manifest.policy
      : undefined;
  const parsed = PACKAGE_POLICY.safeParse(policy ?? {});
  if (!parsed.success) {
    throw new Error(`${path}'s policy doesn't read: ${parsed.error.message}`);
  }
  return parsed.data;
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
  return (Object.keys(DESCRIBERS) as (keyof PackagePolicy)[]).flatMap((key) => {
    const describe = DESCRIBERS[key] as Describer<unknown> | null;
    return describe === null ? [] : describe(before[key], after[key], context);
  });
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
