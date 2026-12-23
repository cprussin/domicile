// Moving through tiles with the arrow keys.

/** How many tiles fit across, from each tile's distance from the top. */
export const columnsOf = (tops: readonly number[]): number => {
  const wrapped = tops.findIndex((top) => top !== tops[0]);
  return Math.max(wrapped === -1 ? tops.length : wrapped, 1);
};

/** How far `key` moves among tiles in `columns`, if it moves. */
export const stepIn = (key: string, columns: number): number | undefined => {
  switch (key) {
    case "ArrowDown": {
      return columns;
    }
    case "ArrowUp": {
      return -columns;
    }
    case "ArrowRight": {
      return columns === 1 ? undefined : 1;
    }
    case "ArrowLeft": {
      return columns === 1 ? undefined : -1;
    }
    default: {
      return undefined;
    }
  }
};
