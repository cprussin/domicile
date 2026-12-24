// The vim-style keys: what a run of them asks for. A key is what it types,
// not where it is, so they are the same letters on every keyboard layout.

/** Where a key goes among the files shown. */
export enum Motion {
  Down,
  Up,
  Left,
  Right,
  RowStart,
  RowEnd,
  First,
  Last,
  ScreenTop,
  ScreenMiddle,
  ScreenBottom,
  HalfPageDown,
  HalfPageUp,
  PageDown,
  PageUp,
  NextFound,
  PreviousFound,
  NextLetter,
  PreviousLetter,
  SameLetter,
  SameLetterBack,
}

/** What is done to files, from here to where a motion after it goes. */
export enum Operator {
  Yank,
  Cut,
  Trash,
}

/** Everything else a key does. */
export enum Act {
  Again,
  Back,
  CommandLine,
  CopyFolder,
  CopyName,
  CopyPath,
  Downloads,
  Find,
  Forward,
  Hidden,
  Home,
  Keys,
  Open,
  Paste,
  PasteInto,
  Preview,
  Quit,
  Recent,
  Redo,
  Rename,
  RenameAll,
  RenameEnd,
  RenameStart,
  RenameStem,
  Reselect,
  ScrollBottom,
  ScrollMiddle,
  ScrollTop,
  Search,
  SortKind,
  SortLargest,
  SortName,
  SortNewest,
  SwapEnds,
  Tag,
  Terminal,
  ToTrash,
  Undo,
  Up,
  View,
  Visual,
}

export enum AskedKind {
  Act,
  Mark,
  Move,
  Operate,
  ToMark,
}

export const Asked = {
  Act: (act: Act, count?: number) => ({
    act,
    count,
    kind: AskedKind.Act as const,
  }),
  /** Marks where the window is as `letter`. */
  Mark: (letter: string) => ({ kind: AskedKind.Mark as const, letter }),
  /** Goes `count` times, or for some to file `count`. */
  Move: (motion: Motion, count?: number, letter?: string) => ({
    count,
    kind: AskedKind.Move as const,
    letter,
    motion,
  }),
  /**
   * Does `operator` as far as `reach` goes, or to `count` files, or with
   * neither to those picked.
   */
  Operate: (operator: Operator, count?: number, reach?: Move) => ({
    count,
    kind: AskedKind.Operate as const,
    operator,
    reach,
  }),
  ToMark: (letter: string) => ({ kind: AskedKind.ToMark as const, letter }),
};

/** Where to go, as `Asked.Move` makes it. */
export type Move = {
  count: number | undefined;
  kind: AskedKind.Move;
  letter: string | undefined;
  motion: Motion;
};

export type Asked = ReturnType<(typeof Asked)[keyof typeof Asked]>;

export enum ReadKind {
  Asked,
  /** They may yet ask for something. */
  More,
  Nothing,
}

const Read = {
  Asked: (asked: Asked) => ({ asked, kind: ReadKind.Asked as const }),
  More: () => ({ kind: ReadKind.More as const }),
  Nothing: () => ({ kind: ReadKind.Nothing as const }),
};

export type Read = ReturnType<(typeof Read)[keyof typeof Read]>;

/** Runs of keys that ask for the same, and what the list of keys says of it. */
export type KeyRow = {
  /** Each a run of keys: `^D` is Ctrl+D. */
  keys: readonly string[];
  says: string;
  ask: (count: number | undefined) => Asked;
  /** Whether these are only for while a visual range is picked. */
  visual?: true;
};

const move =
  (motion: Motion): KeyRow["ask"] =>
  (count) =>
    Asked.Move(motion, count);

const act =
  (what: Act): KeyRow["ask"] =>
  (count) =>
    Asked.Act(what, count);

const operate =
  (operator: Operator): KeyRow["ask"] =>
  (count) =>
    Asked.Operate(operator, count);

export const KEY_GROUPS: readonly {
  title: string;
  rows: readonly KeyRow[];
}[] = [
  {
    rows: [
      {
        ask: move(Motion.Left),
        keys: ["h"],
        says: "Left, or out of the folder in a list",
      },
      { ask: move(Motion.Down), keys: ["j"], says: "Down" },
      { ask: move(Motion.Up), keys: ["k"], says: "Up" },
      {
        ask: move(Motion.Right),
        keys: ["l"],
        says: "Right, or open it in a list",
      },
      {
        ask: move(Motion.RowStart),
        keys: ["0", "^"],
        says: "Start of the row",
      },
      { ask: move(Motion.RowEnd), keys: ["$"], says: "End of the row" },
      { ask: move(Motion.First), keys: ["gg"], says: "First file" },
      {
        ask: move(Motion.Last),
        keys: ["G"],
        says: "Last file, or the 5th with 5G",
      },
      { ask: move(Motion.ScreenTop), keys: ["H"], says: "Top of the window" },
      {
        ask: move(Motion.ScreenMiddle),
        keys: ["M"],
        says: "Middle of the window",
      },
      {
        ask: move(Motion.ScreenBottom),
        keys: ["L"],
        says: "Bottom of the window",
      },
      {
        ask: move(Motion.HalfPageDown),
        keys: ["^D"],
        says: "Half a page down",
      },
      { ask: move(Motion.HalfPageUp), keys: ["^U"], says: "Half a page up" },
      { ask: move(Motion.PageDown), keys: ["PageDown"], says: "A page down" },
      { ask: move(Motion.PageUp), keys: ["PageUp", "^B"], says: "A page up" },
      {
        ask: move(Motion.SameLetter),
        keys: [";"],
        says: "Next with the same letter",
      },
      {
        ask: move(Motion.SameLetterBack),
        keys: [","],
        says: "Previous with the same letter",
      },
    ],
    title: "Move",
  },
  {
    rows: [
      { ask: act(Act.Open), keys: ["o"], says: "Open" },
      { ask: act(Act.Up), keys: ["-"], says: "Out to the folder it is in" },
      { ask: act(Act.Back), keys: ["^O", "''", "``"], says: "Back" },
      { ask: act(Act.Forward), keys: ["^I"], says: "Forward" },
      { ask: act(Act.Home), keys: ["gh"], says: "Home" },
      { ask: act(Act.Downloads), keys: ["gd"], says: "Downloads" },
      { ask: act(Act.Recent), keys: ["gr"], says: "Recent" },
      { ask: act(Act.ToTrash), keys: ["gt"], says: "Trash" },
    ],
    title: "Go",
  },
  {
    rows: [
      {
        ask: act(Act.Visual),
        keys: ["v", "V"],
        says: "Pick from here to where you go",
      },
      {
        ask: act(Act.SwapEnds),
        keys: ["o"],
        says: "Go to the other end while picking",
        visual: true,
      },
      {
        ask: act(Act.Reselect),
        keys: ["gv"],
        says: "Pick the same files again",
      },
      { ask: act(Act.Tag), keys: ["t"], says: "Pick this one too, and go on" },
    ],
    title: "Pick",
  },
  {
    rows: [
      { ask: operate(Operator.Cut), keys: ["x"], says: "Cut what is picked" },
      { ask: operate(Operator.Trash), keys: ["D"], says: "Move to the trash" },
      { ask: act(Act.Paste), keys: ["p"], says: "Paste" },
      {
        ask: act(Act.PasteInto),
        keys: ["P"],
        says: "Paste into the folder picked",
      },
      { ask: act(Act.Undo), keys: ["u"], says: "Undo" },
      { ask: act(Act.Redo), keys: ["^R"], says: "Redo" },
      { ask: act(Act.Again), keys: ["."], says: "Do the last change again" },
      { ask: act(Act.Rename), keys: ["r", "cw"], says: "Rename" },
      {
        ask: act(Act.RenameAll),
        keys: ["cc"],
        says: "Rename, with the ending",
      },
      {
        ask: act(Act.RenameStart),
        keys: ["i", "I"],
        says: "Add to the start of the name",
      },
      { ask: act(Act.RenameStem), keys: ["a"], says: "Add before the ending" },
      {
        ask: act(Act.RenameEnd),
        keys: ["A"],
        says: "Add to the end of the name",
      },
      { ask: act(Act.CopyPath), keys: ["yp"], says: "Copy the path as text" },
      { ask: act(Act.CopyName), keys: ["yn"], says: "Copy the name as text" },
      {
        ask: act(Act.CopyFolder),
        keys: ["yd"],
        says: "Copy the folder's path as text",
      },
    ],
    title: "Change",
  },
  {
    rows: [
      { ask: act(Act.Find), keys: ["/"], says: "Find in this folder" },
      { ask: move(Motion.NextFound), keys: ["n"], says: "Next found" },
      { ask: move(Motion.PreviousFound), keys: ["N"], says: "Previous found" },
      { ask: act(Act.Search), keys: ["gs"], says: "Search everywhere" },
      { ask: act(Act.CommandLine), keys: [":"], says: "Command line" },
      { ask: act(Act.Terminal), keys: ["!"], says: "Terminal in this folder" },
      { ask: act(Act.Keys), keys: ["?"], says: "These keys" },
      { ask: act(Act.Quit), keys: ["ZZ", "ZQ"], says: "Close the window" },
    ],
    title: "Find and run",
  },
  {
    rows: [
      { ask: act(Act.Hidden), keys: ["zh"], says: "Hidden files" },
      { ask: act(Act.View), keys: ["zv"], says: "Grid or list" },
      { ask: act(Act.Preview), keys: ["zp"], says: "Preview" },
      { ask: act(Act.ScrollTop), keys: ["zt"], says: "Scroll it to the top" },
      {
        ask: act(Act.ScrollMiddle),
        keys: ["zz"],
        says: "Scroll it to the middle",
      },
      {
        ask: act(Act.ScrollBottom),
        keys: ["zb"],
        says: "Scroll it to the bottom",
      },
      { ask: act(Act.SortName), keys: ["sn"], says: "Sort by name" },
      { ask: act(Act.SortNewest), keys: ["sm"], says: "Sort by newest" },
      { ask: act(Act.SortLargest), keys: ["ss"], says: "Sort by largest" },
      { ask: act(Act.SortKind), keys: ["sk"], says: "Sort by kind" },
    ],
    title: "Look",
  },
];

const ROWS = KEY_GROUPS.flatMap(({ rows }) => rows);

const asksIn = (visual: boolean): ReadonlyMap<string, KeyRow["ask"]> =>
  new Map(
    ROWS.filter((row) => visual || row.visual !== true).flatMap(
      ({ ask, keys }) => keys.map((run) => [run, ask] as const),
    ),
  );

const NORMAL = asksIn(false);
const VISUAL = asksIn(true);

/** What operators do, by the key that starts them. */
const OPERATORS: ReadonlyMap<string, Operator> = new Map([
  ["d", Operator.Cut],
  ["y", Operator.Yank],
]);

/** What `keys`, pressed one after the other, ask for so far. */
export const readKeys = (keys: readonly string[], visual: boolean): Read => {
  const { count, rest } = counted(keys);
  const [first, second, ...more] = rest;
  const operator = first === undefined ? undefined : OPERATORS.get(first);
  if (first === undefined) {
    return Read.More();
  } else if (operator !== undefined && visual) {
    return Read.Asked(Asked.Operate(operator));
  } else {
    const run = rest.join("");
    const ask = (visual ? VISUAL : NORMAL).get(run);
    if (ask !== undefined) {
      return Read.Asked(ask(count));
    } else if (operator !== undefined) {
      return readOperator(operator, first, rest.slice(1), count);
    } else if (TAKES_LETTER.has(first)) {
      return second === undefined || more.length > 0
        ? Read.More()
        : readLetter(first, second, count);
    } else {
      return [...NORMAL.keys()].some((each) => each.startsWith(run))
        ? Read.More()
        : Read.Nothing();
    }
  }
};

/** What follows an operator: itself again, a count, or a motion. */
const readOperator = (
  operator: Operator,
  key: string,
  after: readonly string[],
  times: number | undefined,
): Read => {
  const { count: own, rest } = counted(after);
  const count =
    times === undefined && own === undefined
      ? undefined
      : (times ?? 1) * (own ?? 1);
  if (rest.length === 0) {
    return Read.More();
  } else if (rest.length === 1 && rest[0] === key) {
    return Read.Asked(Asked.Operate(operator, count));
  } else {
    const read = readKeys(rest, false);
    switch (read.kind) {
      case ReadKind.Asked: {
        return read.asked.kind === AskedKind.Move
          ? Read.Asked(
              Asked.Operate(operator, undefined, { ...read.asked, count }),
            )
          : Read.Nothing();
      }
      case ReadKind.More: {
        // Such as a second operator, which no motion starts with.
        return rest[0] !== undefined && OPERATORS.has(rest[0])
          ? Read.Nothing()
          : read;
      }
      case ReadKind.Nothing: {
        return read;
      }
    }
  }
};

/** Keys that take any key after them. */
const TAKES_LETTER: ReadonlySet<string> = new Set(["f", "F", "m", "'", "`"]);

const readLetter = (
  key: string,
  letter: string,
  count: number | undefined,
): Read => {
  if ([...letter].length !== 1) {
    return Read.Nothing();
  } else if (key === "f" || key === "F") {
    return Read.Asked(
      Asked.Move(
        key === "f" ? Motion.NextLetter : Motion.PreviousLetter,
        count,
        letter,
      ),
    );
  } else if (/^\p{L}$/u.test(letter)) {
    return Read.Asked(key === "m" ? Asked.Mark(letter) : Asked.ToMark(letter));
  } else {
    return Read.Nothing();
  }
};

/** The count `keys` start with, if any, and the keys after it. */
const counted = (
  keys: readonly string[],
): { count: number | undefined; rest: readonly string[] } => {
  const end = keys.findIndex((key, index) =>
    index === 0 ? !/^[1-9]$/u.test(key) : !/^\d$/u.test(key),
  );
  const digits = end === -1 ? keys.length : end;
  return {
    count:
      digits === 0
        ? undefined
        : Math.min(Number(keys.slice(0, digits).join("")), MOST),
    rest: keys.slice(digits),
  };
};

/** The most times a count does anything, as no folder shows more files. */
const MOST = 1e7;

/** The keys that count with Ctrl held, as `^D`. */
const CTRL_KEYS: ReadonlySet<string> = new Set(
  ROWS.flatMap(({ keys }) => keys).filter((run) => /^\^[A-Z]$/u.test(run)),
);

type Press = Pick<KeyboardEvent, "altKey" | "ctrlKey" | "key" | "metaKey">;

/** What `press` is in a run of keys, if it can be in one. */
export const keyOf = ({
  altKey,
  ctrlKey,
  key,
  metaKey,
}: Press): string | undefined => {
  if (altKey || metaKey) {
    return undefined;
  } else if (ctrlKey) {
    const held = `^${key.toUpperCase()}`;
    return CTRL_KEYS.has(held) ? held : undefined;
  } else if (key === "F1") {
    return "?";
  } else {
    return (key !== " " && [...key].length === 1) ||
      key === "PageDown" ||
      key === "PageUp"
      ? key
      : undefined;
  }
};

/** What `keys` can go on to be, as the rest of each run and what it does. */
export const hintsOf = (
  keys: readonly string[],
): readonly { rest: string; says: string }[] => {
  const run = counted(keys).rest.join("");
  return run === ""
    ? []
    : ROWS.flatMap(({ keys: runs, says }) =>
        runs
          .filter((each) => each.startsWith(run) && !/^\^|^Page/u.test(each))
          .map((each) => ({ rest: each.slice(run.length), says })),
      );
};
