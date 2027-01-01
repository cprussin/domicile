/**
 * `text` if it is at most `bytes` long as UTF-8, and otherwise as many of its
 * last words as fit, after an ellipsis.
 */
export const endOf = (text: string, bytes: number): string => {
  const encoded = new TextEncoder().encode(text);
  if (encoded.length <= bytes) {
    return text;
  } else {
    const start = encoded.length - bytes + new TextEncoder().encode("…").length;
    // The first word may be cut, and with it a character.
    const end = new TextDecoder().decode(encoded.slice(start));
    return `…${end.slice(end.indexOf(" ") + 1)}`;
  }
};
