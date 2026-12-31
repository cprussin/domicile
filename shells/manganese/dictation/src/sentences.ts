/**
 * The sentences of `said`, each to be tidied by itself. One that starts by
 * taking something back stays with the one before it, which it changes.
 */
export const sentencesOf = (said: string): readonly string[] =>
  said
    .split(BETWEEN)
    .filter((sentence) => sentence !== "")
    .reduce<readonly string[]>((sentences, sentence) => {
      const before = sentences.at(-1);
      return before !== undefined && TAKES_BACK.test(sentence)
        ? [...sentences.slice(0, -1), `${before} ${sentence}`]
        : [...sentences, sentence];
    }, []);

const BETWEEN = /(?<=[.?!…]["”’')\]]*)\s+/;

const TAKES_BACK =
  /^(?:(?:um|uh),? )?(?:no|sorry|actually|i mean|scratch that|wait|or rather|rather|make that|never ?mind)\b/i;
