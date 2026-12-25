// Ids, the most recently used first.

/** `recent` without the ids no longer in `listed`, and with its new ones last. */
export const withListed = (
  recent: readonly string[],
  listed: readonly string[],
): readonly string[] => {
  const kept = recent.filter((id) => listed.includes(id));
  const added = listed.filter((id) => !recent.includes(id));
  return kept.length === recent.length && added.length === 0
    ? recent
    : [...kept, ...added];
};

/** `recent` with `id` first. */
export const used = (
  recent: readonly string[],
  id: string,
): readonly string[] =>
  recent[0] === id ? recent : [id, ...recent.filter((other) => other !== id)];
