/**
 * The key of a press, with a letter in lowercase unless Shift is held. Caps
 * Lock capitalizes a letter without Shift, and is no part of a chord. Named
 * keys such as `ArrowLeft` stay as they are.
 */
export const caseFolded = ({
  key,
  shiftKey,
}: {
  key: string;
  shiftKey: boolean;
}): string => (key.length === 1 && !shiftKey ? key.toLowerCase() : key);
