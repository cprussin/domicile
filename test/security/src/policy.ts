/**
 * The security half of each package's package.json policy: for each package,
 * what its code uses (./capabilities) and the network addresses it names
 * (./endpoints). Both are generated from the tree; each entry's why, and an
 * endpoint's `kind`, are written by hand.
 */
import type { AddedLine } from "./added-line";
import { useMap } from "./capability-findings";
import type { Endpoint, EndpointMap } from "./endpoints";
import { endpointMap } from "./endpoints";

/**
 * One entry of a list (`env`, `programs`, `eval`, `globals`): why the package
 * needs it and, for one listed by file, each file of the package that uses
 * it, by its path from the package's root, and how many lines there do.
 */
export type ListEntry = {
  readonly why: string;
  readonly files?: Readonly<Record<string, number>> | undefined;
};

/**
 * One package's policy. A list is left out when it is empty;
 * test/architecture's keys are carried through untouched.
 */
export type PackagePolicy = {
  readonly clusterReason?: string | undefined;
  readonly layer?: string | undefined;
  readonly layerExceptions?: Readonly<Record<string, string>> | undefined;
  readonly typeClusterReasons?: Readonly<Record<string, string>> | undefined;
  readonly env?: Readonly<Record<string, ListEntry>> | undefined;
  readonly programs?: Readonly<Record<string, ListEntry>> | undefined;
  readonly eval?: Readonly<Record<string, ListEntry>> | undefined;
  readonly globals?: Readonly<Record<string, ListEntry>> | undefined;
  /** Why the package uses the network at all; where to is `endpoints`. */
  readonly network?: string | undefined;
  readonly endpoints?: Readonly<Record<string, Endpoint>> | undefined;
  readonly files?: Readonly<Record<string, PinnedFile>> | undefined;
};

/** A file the gate reads only by its hash, with why it has to be that way. */
export type PinnedFile = {
  readonly sha256: string;
  readonly why: string;
};

/** Every package's policy, by package root. */
export type Policy = Readonly<Record<string, PackagePolicy>>;

/** Each package's endpoints in `policy`. */
export const endpointsIn = (policy: Policy): EndpointMap =>
  Object.fromEntries(
    Object.entries(policy).flatMap(([root, { endpoints }]) =>
      endpoints === undefined ? [] : [[root, endpoints]],
    ),
  );

/**
 * The policy `lines` (every line of the tree) call for: `listed`'s, with what
 * its code uses and the endpoints it names regenerated, keeping each why and
 * each endpoint's `kind`. A package left with nothing is left out.
 */
export const policyMap = (
  lines: readonly AddedLine[],
  roots: readonly string[],
  listed: Policy = {},
): Record<string, PackagePolicy> => {
  const uses = useMap(lines, roots, listed);
  const endpoints = endpointMap(lines, roots, endpointsIn(listed));
  return Object.fromEntries(
    [
      ...new Set([
        ...Object.keys(listed),
        ...Object.keys(uses),
        ...Object.keys(endpoints),
      ]),
    ]
      .sort()
      .flatMap((root) => {
        const {
          endpoints: _endpoints,
          env: _env,
          eval: _eval,
          globals: _globals,
          network: _network,
          programs: _programs,
          ...kept
        } = listed[root] ?? {};
        const policy: PackagePolicy = {
          ...kept,
          ...uses[root],
          ...(endpoints[root] === undefined
            ? {}
            : { endpoints: endpoints[root] }),
        };
        return Object.keys(policy).length === 0 ? [] : [[root, policy]];
      }),
  );
};
