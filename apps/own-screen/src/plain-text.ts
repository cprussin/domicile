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
