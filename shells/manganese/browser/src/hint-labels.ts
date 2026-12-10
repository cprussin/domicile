// Labels for a keyboard hint mode, made as Vimium's link hints are.
//
// Uses Vimium 2.4.2's default alphabet (`linkHintCharacters` in
// `lib/settings.js`) and its `AlphabetHints.hintStrings` in
// `content_scripts/link_hints.js`, so a Vimium user gets the labels they
// expect. The alphabet starts on the home row, so a page with few targets
// gets home-row labels.

const HINT_CHARACTERS: readonly string[] = [..."sadfjklewcmpgh"];

/** What the keys typed so far pick out of a hint mode's labels. */
export enum HintMatchKind {
  Chosen,
  Narrowed,
  Missed,
}

export const HintMatch = {
  /** One label starts with the keys: activate its target. */
  Chosen: (index: number) => ({ index, kind: HintMatchKind.Chosen as const }),
  /** No label starts with the keys: leave the mode, as Vimium does. */
  Missed: () => ({ kind: HintMatchKind.Missed as const }),
  /** Several labels start with the keys: show only these. */
  Narrowed: (indices: readonly number[]) => ({
    indices,
    kind: HintMatchKind.Narrowed as const,
  }),
};

export type HintMatch = ReturnType<(typeof HintMatch)[keyof typeof HintMatch]>;

/**
 * A label for each of `count` targets, each as short as `count` allows.
 *
 * No label starts another, so typing one never completes another first.
 * Sorted, then reversed, as Vimium does, so labels sharing a first key sit
 * apart.
 */
export const hintLabels = (count: number): readonly string[] =>
  labelsFrom(HINT_CHARACTERS, count)
    .toSorted()
    .map((label) => [...label].reverse().join(""));

/** Which of `labels` the keys `typed` so far pick, by index into `labels`. */
export const hintMatch = (
  labels: readonly string[],
  typed: string,
): HintMatch => {
  const indices = labels.flatMap((label, index) =>
    label.startsWith(typed) ? [index] : [],
  );
  const [first, ...others] = indices;
  if (first === undefined) {
    return HintMatch.Missed();
  } else if (others.length === 0) {
    return HintMatch.Chosen(first);
  } else {
    return HintMatch.Narrowed(indices);
  }
};

/**
 * The first `count` labels of Vimium's queue, from `level`: the labels of
 * one length, in the order Vimium queues them.
 *
 * Vimium lengthens queued labels in order until the queue holds `count`.
 * Each one lengthened becomes one per character, a gain of one less than the
 * alphabet's size, so `lengthened` is the fewest that reach `count`. When
 * that is more than the level holds, the whole level is lengthened and the
 * next level goes on.
 */
const labelsFrom = (
  level: readonly string[],
  count: number,
): readonly string[] => {
  const lengthened = Math.max(
    0,
    Math.ceil((count - level.length) / (HINT_CHARACTERS.length - 1)),
  );
  if (lengthened > level.length) {
    return labelsFrom(longer(level), count);
  } else {
    return [
      ...level.slice(lengthened),
      ...longer(level.slice(0, lengthened)),
    ].slice(0, count);
  }
};

/** Each label one character longer, in Vimium's order: a character, then it. */
const longer = (labels: readonly string[]): readonly string[] =>
  labels.flatMap((label) =>
    HINT_CHARACTERS.map((character) => character + label),
  );
