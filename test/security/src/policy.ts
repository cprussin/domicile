/**
 * The capability policy, a capabilities.json at each package's root: for each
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

/** One package's entry. Each half is left out when it is empty. */
export type PackagePolicy = {
  readonly capabilities?: readonly Capability[] | undefined;
  readonly endpoints?: Readonly<Record<string, Endpoint>> | undefined;
};

/** capabilities.json. */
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
 * The policy `lines` (every line of the tree) call for, keeping each
 * endpoint's `kind` and `why` from `listed`.
 */
export const policyMap = (
  lines: readonly AddedLine[],
  roots: readonly string[],
  listed: Policy = {},
): Record<string, PackagePolicy> => {
  const capabilities = capabilityMap(lines, roots);
  const endpoints = endpointMap(lines, roots, endpointsIn(listed));
  return Object.fromEntries(
    [...new Set([...Object.keys(capabilities), ...Object.keys(endpoints)])]
      .sort()
      .map((root) => [
        root,
        {
          ...(capabilities[root] === undefined
            ? {}
            : { capabilities: capabilities[root] }),
          ...(endpoints[root] === undefined
            ? {}
            : { endpoints: endpoints[root] }),
        },
      ]),
  );
};
