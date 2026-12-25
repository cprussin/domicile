/**
 * The key a page's own shortcut, such as Ctrl+L, is matched against: the
 * character `event` types, or the one at its place on a US keyboard when the
 * layout types no Latin letter on a letter key or no digit or symbol on a
 * number key. Ctrl+L is then Ctrl+Д on a Russian layout, and Ctrl+0 is Ctrl+à
 * on a French one, as in Chrome.
 */
export const shortcutKey = ({
  code,
  key,
}: Pick<KeyboardEvent, "code" | "key">): string => {
  const letter = /^Key(.)$/.exec(code)?.[1];
  const digit = /^Digit(.)$/.exec(code)?.[1];
  if (letter !== undefined && NOT_LATIN.test(key)) {
    return letter.toLowerCase();
  } else if (digit !== undefined && NOT_ASCII.test(key)) {
    return digit;
  } else {
    return key;
  }
};

/** What a key of another script types: one letter, or two as Arabic's لا. */
const NOT_LATIN = /^(?!\p{Script=Latin})\p{Letter}{1,2}$/u;

/** One character past ASCII: `à`, or a Persian digit. */
const NOT_ASCII = /^[^\p{ASCII}]$/u;
