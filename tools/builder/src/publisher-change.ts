// Compares who published two versions of a shell.

import type { Project, Publisher } from "./publisher";

export enum PublisherChangeKind {
  Found,
  Lost,
  Other,
  Same,
  Unknown,
}

/** How an update's publisher compares with the version there is. */
export const PublisherChange = {
  /** The project `to` published it. Who published the last one isn't known. */
  Found: (to: string) => ({ kind: PublisherChangeKind.Found as const, to }),
  /** Nobody can tell who published it, though `from` did the last one. */
  Lost: (from: string) => ({ from, kind: PublisherChangeKind.Lost as const }),
  /** The project `to` published it, and another, `from`, the last one. */
  Other: (from: string, to: string) => ({
    from,
    kind: PublisherChangeKind.Other as const,
    to,
  }),
  /** The project that published the last one did, by the name it has. */
  Same: (to: string) => ({ kind: PublisherChangeKind.Same as const, to }),
  /** Nobody can tell who published it, or the last one. */
  Unknown: () => ({ kind: PublisherChangeKind.Unknown as const }),
};

export type PublisherChange = ReturnType<
  (typeof PublisherChange)[keyof typeof PublisherChange]
>;

/**
 * How `to` compares with `from`, which is `undefined` if it was never looked
 * up. A shell from an address the user named has nothing to compare.
 */
export const publisherChange = (
  from: Publisher | undefined,
  to: Publisher | undefined,
): PublisherChange | undefined =>
  to === undefined ? undefined : compared(from?.project, to.project);

const compared = (
  from: Project | undefined,
  to: Project | undefined,
): PublisherChange => {
  if (to === undefined) {
    return from === undefined
      ? PublisherChange.Unknown()
      : PublisherChange.Lost(from.repository);
  } else if (from === undefined) {
    return PublisherChange.Found(to.repository);
  } else {
    return isSame(from, to)
      ? PublisherChange.Same(to.repository)
      : PublisherChange.Other(from.repository, to.repository);
  }
};

/** Whether two builds are one project's, which may have been renamed since. */
const isSame = (one: Project, other: Project): boolean =>
  one.issuer === other.issuer &&
  one.id === other.id &&
  one.owner === other.owner;
