/** `count` with its noun, such as `3 pages`. */
export const plural = (
  count: number,
  noun: string,
  many = `${noun}s`,
): string => `${String(count)} ${count === 1 ? noun : many}`;
