// Finds who published an installed shell.

import { OriginKind, originOf } from "./lockfile";
import { attestationsOf } from "./npm-attestations";
import { installedName } from "./package";
import type { Installed, Pin } from "./pins";
import { parseManifest } from "./project";
import type { Publisher } from "./publisher";
import { publisherOf, UNKNOWN } from "./publisher";

/**
 * Who published the shell that `installed` has, or `undefined` for one from an
 * address the user named, which says that itself. Its own packages aren't
 * checked.
 *
 * @throws If its publisher's signature is wrong, or npm can't say.
 */
export const publisherIn = async (
  { lock, manifest }: Installed,
  attestations: typeof attestationsOf = attestationsOf,
): Promise<Publisher | undefined> => {
  const origin = originOf(lock, installedName(parseManifest(manifest)));
  switch (origin.kind) {
    case OriginKind.Address: {
      return undefined;
    }
    case OriginKind.Npm: {
      return publisherOf(origin.release, await attestations(origin.release));
    }
    case OriginKind.OtherRegistry: {
      return UNKNOWN;
    }
  }
};

/**
 * Who published the version in `pin`. One pinned before Domicile kept that, or
 * while npm couldn't be reached, is looked up, so an update from someone else
 * can't pass for the first one known.
 *
 * @throws As {@link publisherIn} does.
 */
export const pinnedPublisher = (
  pin: Pin,
  attestations: typeof attestationsOf = attestationsOf,
): Promise<Publisher | undefined> =>
  pin.publisher === undefined
    ? publisherIn(pin, attestations)
    : Promise.resolve(pin.publisher);
