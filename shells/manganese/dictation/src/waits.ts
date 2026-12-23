/** Something that is so or not, and can be waited for. */
export type Waits = {
  set: (so: boolean) => void;
  /** Settles once it is so: at once when it is. */
  until: () => Promise<void>;
};

export const waits = (): Waits => {
  const state = { so: true };
  const waiting = new Set<() => void>();
  return {
    set: (so) => {
      state.so = so;
      if (so) {
        for (const settle of waiting) {
          settle();
        }
        waiting.clear();
      }
    },
    until: () =>
      state.so
        ? Promise.resolve()
        : new Promise((settle) => {
            waiting.add(settle);
          }),
  };
};
