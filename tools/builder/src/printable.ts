/**
 * Control characters, which can move a terminal's cursor and erase what it
 * shows, and characters that are invisible or reorder the text around them.
 */
const HIDDEN = /[^\P{C}\t]/gu;

/**
 * `text` with what a terminal wouldn't show written out, as `\u{1b}`, so a
 * package's own words can't hide any of its changes.
 */
export const printable = (text: string): string =>
  text.replaceAll(
    HIDDEN,
    (hidden) => `\\u{${(hidden.codePointAt(0) ?? 0).toString(16)}}`,
  );
