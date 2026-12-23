/**
 * What a shell's author wrote, as one line with nothing hidden in it. An
 * invisible character, such as one that turns text right to left, could change
 * how the words around it read.
 */
export const plainText = (text: string): string =>
  text
    .replaceAll(/[\p{Zl}\p{Zp}\s]+/gu, " ")
    .replaceAll(/\p{C}/gu, "")
    .trim();

/** What fits on one line of a button. */
const FITS = 22;

/** `text` cut to fit a button. An application can write it, at any length. */
export const shortened = (text: string): string => {
  const characters = [...text];
  return characters.length <= FITS
    ? text
    : `${characters
        .slice(0, FITS - 1)
        .join("")
        .trimEnd()}…`;
};
