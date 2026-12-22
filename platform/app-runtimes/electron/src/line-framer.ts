/**
 * Splits text that arrives in pieces into lines: the function returned takes
 * each piece and gives the lines it ends. Each piece is searched once, so a
 * long line costs no more than its length. `split` splits a piece at its line
 * ends.
 */
export const createLineFramer = (
  split: (text: string) => string[] = (text) => text.split("\n"),
) => {
  /** The pieces of the line that hasn't ended. */
  let held: string[] = [];
  return (piece: string): string[] => {
    const lines = split(piece);
    const last = lines.pop() ?? "";
    const [first, ...rest] = lines;
    if (first === undefined) {
      held.push(last);
      return [];
    } else {
      const ended = [...held, first].join("");
      held = [last];
      return [ended, ...rest];
    }
  };
};
