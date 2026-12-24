// Changes the user can undo and redo.

export type History<State> = {
  past: readonly State[];
  now: State;
  future: readonly State[];
};

/** How many changes can be undone. */
const MOST = 100;

export const newHistory = <State>(now: State): History<State> => ({
  future: [],
  now,
  past: [],
});

/** `history` with `next` done. A change that changed nothing is not kept. */
export const done = <State>(
  history: History<State>,
  next: State,
): History<State> =>
  next === history.now
    ? history
    : {
        future: [],
        now: next,
        past: [...history.past, history.now].slice(-MOST),
      };

export const undone = <State>(history: History<State>): History<State> => {
  const { future, now, past } = history;
  return past.length === 0
    ? history
    : {
        future: [now, ...future],
        now: past.at(-1) as State,
        past: past.slice(0, -1),
      };
};

export const redone = <State>(history: History<State>): History<State> => {
  const { future, now, past } = history;
  return future.length === 0
    ? history
    : {
        future: future.slice(1),
        now: future[0] as State,
        past: [...past, now],
      };
};
