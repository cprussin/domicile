/**
 * Whether `tidied` says what `said` does. It can lack only what was filler,
 * said again right after, or taken back in so many words, and add only
 * numbers, as those are written another way than they are said.
 */
export const keepsMeaning = (said: string, tidied: string): boolean => {
  const before = wordsOf(said);
  const known = new Set(before);
  return changesBetween(before, wordsOf(tidied)).every(
    ({ added, from, lost }) =>
      added.every((word) => known.has(word) || NUMBER.test(word)) &&
      isMeantLost(before, from, lost),
  );
};

const isMeantLost = (
  said: readonly string[],
  from: number,
  lost: readonly string[],
): boolean => {
  const to = from + lost.length;
  const after = said.slice(to, to + lost.length + 4);
  return (
    lost.every(
      (word) =>
        FILLERS.has(word) ||
        NUMBER.test(word) ||
        // Said again, or cut off and then said whole.
        after.some((later) => later.startsWith(word)),
    ) ||
    // Started again another way: "I want to, I need to".
    (lost.length <= LONGEST_START && lost[0] === said[to]) ||
    TAKES_BACK.test(said.slice(Math.max(0, from - 1), to + 3).join(" "))
  );
};

/** The most words a sentence is given up after. */
const LONGEST_START = 5;

const wordsOf = (text: string): readonly string[] =>
  text
    .toLowerCase()
    .replaceAll(/['’]/g, "")
    .match(/[\p{L}\p{N}$]+/gu) ?? [];

/** Words that can go without a trace. */
const FILLERS: ReadonlySet<string> = new Set(
  "a and but i in is it just like mean of or so that the to was well what you know".split(
    " ",
  ),
);

const NUMBER =
  /\d|^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|million|point|percent|dollars?|half)$/;

const TAKES_BACK =
  /\b(?:no|sorry|actually|i mean|scratch that|wait|rather|never ?mind|make that)\b/;

/** Where one text says other words than another. */
type Change = {
  /** Where in the first text. */
  from: number;
  lost: readonly string[];
  added: readonly string[];
};

/** The changes that make `before` into `after`, keeping the most words. */
const changesBetween = (
  before: readonly string[],
  after: readonly string[],
): readonly Change[] => {
  const kept = [
    ...keptBetween(before, after),
    { inAfter: after.length, inBefore: before.length },
  ];
  return kept
    .map(({ inAfter, inBefore }, n) => {
      const last = kept[n - 1] ?? { inAfter: -1, inBefore: -1 };
      const from = last.inBefore + 1;
      return {
        added: after.slice(last.inAfter + 1, inAfter),
        from,
        lost: before.slice(from, inBefore),
      };
    })
    .filter(({ added, lost }) => added.length + lost.length > 0);
};

type Kept = { inBefore: number; inAfter: number };

/** The longest run of words both texts have, in order. */
const keptBetween = (
  before: readonly string[],
  after: readonly string[],
): readonly Kept[] => {
  // How many words the texts share from each place on.
  const width = after.length + 1;
  const shared = new Uint16Array((before.length + 1) * width);
  const sharedFrom = (inBefore: number, inAfter: number): number =>
    shared[inBefore * width + inAfter] ?? 0;
  for (const inBefore of before.keys().toArray().reverse()) {
    for (const inAfter of after.keys().toArray().reverse()) {
      shared[inBefore * width + inAfter] =
        before[inBefore] === after[inAfter]
          ? sharedFrom(inBefore + 1, inAfter + 1) + 1
          : Math.max(
              sharedFrom(inBefore + 1, inAfter),
              sharedFrom(inBefore, inAfter + 1),
            );
    }
  }
  const kept: Kept[] = [];
  const at = { inAfter: 0, inBefore: 0 };
  while (at.inBefore < before.length && at.inAfter < after.length) {
    if (
      sharedFrom(at.inBefore + 1, at.inAfter) ===
      sharedFrom(at.inBefore, at.inAfter)
    ) {
      // Kept later in the text just as well: of a word said twice, the first
      // is the one lost.
      at.inBefore += 1;
    } else if (before[at.inBefore] === after[at.inAfter]) {
      kept.push({ ...at });
      at.inBefore += 1;
      at.inAfter += 1;
    } else {
      at.inAfter += 1;
    }
  }
  return kept;
};
