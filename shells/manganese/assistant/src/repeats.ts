/** The words in a row that are no accident. */
const RUN = 5;

/**
 * Whether `heard`, which began while `said` was read aloud, is some of it: the
 * microphone took the assistant's voice for the user's. Then a page it read
 * from would be giving it orders.
 */
export const repeats = (said: string, heard: string): boolean => {
  const all = ` ${wordsOf(said).join(" ")} `;
  const words = wordsOf(heard);
  return words.some(
    (_, at) =>
      at + RUN <= words.length &&
      all.includes(` ${words.slice(at, at + RUN).join(" ")} `),
  );
};

const wordsOf = (text: string): readonly string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
