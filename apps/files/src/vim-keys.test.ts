import { describe, expect, it } from "bun:test";

import {
  Act,
  Asked,
  hintsOf,
  KEY_GROUPS,
  keyOf,
  Motion,
  Operator,
  ReadKind,
  readKeys,
} from "./vim-keys";

/** What typing `text` asks for, a key at a time: `"more"` until it does. */
const typed = (text: string, visual = false) => {
  const read = readKeys([...text], visual);
  switch (read.kind) {
    case ReadKind.Asked: {
      return read.asked;
    }
    case ReadKind.More: {
      return "more";
    }
    case ReadKind.Nothing: {
      return "nothing";
    }
  }
};

describe(readKeys, () => {
  it("moves, as many times as the count before it", () => {
    expect(typed("j")).toEqual(Asked.Move(Motion.Down));
    expect(typed("12")).toBe("more");
    expect(typed("120j")).toEqual(Asked.Move(Motion.Down, 120));
    expect(typed("0")).toEqual(Asked.Move(Motion.RowStart));
  });

  it("waits for the rest of a longer run", () => {
    expect(typed("g")).toBe("more");
    expect(typed("gg")).toEqual(Asked.Move(Motion.First));
    expect(typed("gq")).toBe("nothing");
    expect(typed("q")).toBe("nothing");
  });

  it("goes to a letter", () => {
    expect(typed("f")).toBe("more");
    expect(typed("2fj")).toEqual(Asked.Move(Motion.NextLetter, 2, "j"));
  });

  it("does an operator to as many files, or as far as a motion", () => {
    expect(typed("y")).toBe("more");
    expect(typed("yy")).toEqual(Asked.Operate(Operator.Yank));
    expect(typed("3dd")).toEqual(Asked.Operate(Operator.Cut, 3));
    expect(typed("d3d")).toEqual(Asked.Operate(Operator.Cut, 3));
    expect(typed("dG")).toEqual(
      Asked.Operate(Operator.Cut, undefined, Asked.Move(Motion.Last)),
    );
    expect(typed("2y3j")).toEqual(
      Asked.Operate(Operator.Yank, undefined, Asked.Move(Motion.Down, 6)),
    );
    expect(typed("dfa")).toEqual(
      Asked.Operate(
        Operator.Cut,
        undefined,
        Asked.Move(Motion.NextLetter, undefined, "a"),
      ),
    );
    expect(typed("dgh")).toBe("nothing");
  });

  it("copies text about a file with a letter after y", () => {
    expect(typed("yp")).toEqual(Asked.Act(Act.CopyPath));
  });

  it("does an operator at once to files picked by a visual range", () => {
    expect(typed("y", true)).toEqual(Asked.Operate(Operator.Yank));
    expect(typed("d", true)).toEqual(Asked.Operate(Operator.Cut));
    expect(typed("o", true)).toEqual(Asked.Act(Act.SwapEnds));
    expect(typed("o")).toEqual(Asked.Act(Act.Open));
  });

  it("makes and goes to marks", () => {
    expect(typed("m")).toBe("more");
    expect(typed("ma")).toEqual(Asked.Mark("a"));
    expect(typed("m1")).toBe("nothing");
    expect(typed("'a")).toEqual(Asked.ToMark("a"));
    expect(typed("`a")).toEqual(Asked.ToMark("a"));
    expect(typed("''")).toEqual(Asked.Act(Act.Back));
  });

  it("gives no run of keys two meanings, or one that hides a longer one", () => {
    const runs = KEY_GROUPS.flatMap(({ rows }) => rows)
      .filter(({ visual }) => visual !== true)
      .flatMap(({ keys }) => keys);
    expect(new Set(runs).size).toBe(runs.length);
    for (const run of runs) {
      expect(
        runs.filter(
          (other) =>
            other !== run &&
            other.startsWith(run) &&
            // Ctrl+D and Page Down are one key.
            !/^\^|^Page/u.test(other),
        ),
      ).toEqual([]);
    }
  });
});

describe(keyOf, () => {
  const press = (key: string, held: { altKey?: true; ctrlKey?: true } = {}) =>
    keyOf({ altKey: false, ctrlKey: false, key, metaKey: false, ...held });

  it("counts a key by what it types, and Ctrl only with the keys that have it", () => {
    expect(press("G")).toBe("G");
    expect(press("$")).toBe("$");
    expect(press("é")).toBe("é");
    expect(press("d", { ctrlKey: true })).toBe("^D");
    expect(press("a", { ctrlKey: true })).toBeUndefined();
    expect(press("h", { altKey: true })).toBeUndefined();
  });

  it("leaves the keys any file manager has", () => {
    expect(["Enter", " ", "ArrowUp", "F2"].map((key) => press(key))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(press("PageDown")).toBe("PageDown");
    expect(press("F1")).toBe("?");
  });
});

describe(hintsOf, () => {
  it("tells how a run can go on", () => {
    expect(hintsOf([])).toEqual([]);
    expect(hintsOf(["2", "c"])).toEqual([
      { rest: "w", says: "Rename" },
      { rest: "c", says: "Rename, with the ending" },
    ]);
  });
});
