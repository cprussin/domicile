/**
 * The capability half of each package's package-policy.json: for each
 * package, the capabilities its shipped code uses (./capabilities) and the
 * network addresses it names (./endpoints). Both halves are generated from the
 * tree, and an endpoint's `kind` and `why` are written by hand.
 */
import type { AddedLine } from "./added-line";
import type { Capability } from "./capabilities";
import type { CapabilityMap } from "./capability-findings";
import { capabilityMap } from "./capability-findings";
import type { Endpoint, EndpointMap } from "./endpoints";
import { endpointMap } from "./endpoints";

/**
 * One package's package-policy.json. The capability half is left out when it
 * is empty; test/architecture's keys are carried through untouched.
 */
export type PackagePolicy = {
  readonly clusterReason?: string | undefined;
  readonly layer?: string | undefined;
  readonly layerExceptions?: Readonly<Record<string, string>> | undefined;
  readonly typeClusterReasons?: Readonly<Record<string, string>> | undefined;
  readonly capabilities?: readonly Capability[] | undefined;
  readonly endpoints?: Readonly<Record<string, Endpoint>> | undefined;
};

/** Every package's package-policy.json, by package root. */
export type Policy = Readonly<Record<string, PackagePolicy>>;

/** Each package's capabilities in `policy`. */
export const capabilitiesIn = (policy: Policy): CapabilityMap =>
  Object.fromEntries(
    Object.entries(policy).flatMap(([root, { capabilities }]) =>
      capabilities === undefined ? [] : [[root, capabilities]],
    ),
  );

/** Each package's endpoints in `policy`. */
export const endpointsIn = (policy: Policy): EndpointMap =>
  Object.fromEntries(
    Object.entries(policy).flatMap(([root, { endpoints }]) =>
      endpoints === undefined ? [] : [[root, endpoints]],
    ),
  );

/**
 * The policy `lines` (every line of the tree) call for: `listed`'s, with its
 * capabilities and endpoints regenerated, keeping each endpoint's `kind` and
 * `why`. A package left with nothing is left out.
 */
export const policyMap = (
  lines: readonly AddedLine[],
  roots: readonly string[],
  listed: Policy = {},
): Record<string, PackagePolicy> => {
  const capabilities = capabilityMap(lines, roots);
  const endpoints = endpointMap(lines, roots, endpointsIn(listed));
  return Object.fromEntries(
    [
      ...new Set([
        ...Object.keys(listed),
        ...Object.keys(capabilities),
        ...Object.keys(endpoints),
      ]),
    ]
      .sort()
      .flatMap((root) => {
        const {
          capabilities: _capabilities,
          endpoints: _endpoints,
          ...kept
        } = listed[root] ?? {};
        const policy: PackagePolicy = {
          ...kept,
          ...(capabilities[root] === undefined
            ? {}
            : { capabilities: capabilities[root] }),
          ...(endpoints[root] === undefined
            ? {}
            : { endpoints: endpoints[root] }),
        };
        return Object.keys(policy).length === 0 ? [] : [[root, policy]];
      }),
  );
};
