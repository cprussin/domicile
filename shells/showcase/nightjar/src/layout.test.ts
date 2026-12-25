import { describe, expect, it } from "bun:test";

import type { Tree } from "./layout";
import {
  Arrangement,
  arranged,
  Direction,
  Half,
  neighborOf,
  panesOf,
  placedIn,
  pulled,
  Split,
  swapped,
  withoutPane,
  withPane,
} from "./layout";

const AREA = { height: 40, width: 160, x: 0, y: 0 };

/** `ids`, each opened beside the last. */
const opened = (...ids: string[]): Tree | undefined =>
  ids.reduce<Tree | undefined>(
    (tree, id, index) => withPane(tree, ids[index - 1], id, undefined, AREA),
    undefined,
  );

describe("withPane", () => {
  it("splits the pane it opens beside along its longer side", () => {
    const placed = placedIn(opened("a", "b", "c"), AREA);
    expect(placed.get("a")).toEqual({ height: 40, width: 80, x: 0, y: 0 });
    expect(placed.get("b")).toEqual({ height: 20, width: 80, x: 80, y: 0 });
    expect(placed.get("c")).toEqual({ height: 20, width: 80, x: 80, y: 20 });
  });

  it("splits the way it is told", () => {
    const tree = withPane(opened("a"), "a", "b", Split.Below, AREA);
    expect(placedIn(tree, AREA).get("b")).toMatchObject({ x: 0, y: 20 });
  });
});

describe("withoutPane", () => {
  it("gives its room to the pane it was split from", () => {
    const placed = placedIn(withoutPane(opened("a", "b", "c"), "b"), AREA);
    expect(placed.get("c")).toEqual({ height: 40, width: 80, x: 80, y: 0 });
    expect(withoutPane(opened("a"), "a")).toBeUndefined();
  });
});

describe("neighborOf", () => {
  it("is the nearest pane that way that is level with it", () => {
    const placed = placedIn(opened("a", "b", "c"), AREA);
    expect(neighborOf(placed, "c", Direction.Left)).toBe("a");
    expect(neighborOf(placed, "c", Direction.Up)).toBe("b");
    expect(neighborOf(placed, "c", Direction.Down)).toBeUndefined();
    expect(neighborOf(placed, "a", Direction.Right)).toBe("b");
  });
});

describe("swapped", () => {
  it("trades two panes' places", () => {
    expect(panesOf(swapped(opened("a", "b", "c"), "a", "c"))).toEqual([
      "c",
      "b",
      "a",
    ]);
  });
});

describe("pulled", () => {
  it("moves the edge between a pane and its neighbor", () => {
    const wider = pulled(opened("a", "b"), "a", Direction.Right, 8, AREA);
    expect(placedIn(wider, AREA).get("a")?.width).toBe(88);
    const narrower = pulled(opened("a", "b"), "b", Direction.Right, 8, AREA);
    expect(placedIn(narrower, AREA).get("b")?.width).toBe(72);
  });

  it("moves the edge on the side it is asked for", () => {
    const tree = arranged(["a", "b", "c"], Arrangement.Columns);
    const left = pulled(tree, "b", Direction.Left, 5, AREA, Half.Second);
    expect(placedIn(left, AREA).get("a")?.width).toBe(48);
  });

  it("leaves each pane room to read", () => {
    const tree = pulled(opened("a", "b"), "a", Direction.Right, 999, AREA);
    expect(placedIn(tree, AREA).get("b")?.width).toBeGreaterThanOrEqual(12);
  });
});

describe("arranged", () => {
  it("puts the first on the left and stacks the rest", () => {
    const placed = placedIn(
      arranged(["a", "b", "c", "d"], Arrangement.Tall),
      AREA,
    );
    expect(placed.get("a")).toEqual({ height: 40, width: 80, x: 0, y: 0 });
    expect(placed.get("d")?.x).toBe(80);
    expect([...placed.values()].slice(1).map(({ height }) => height)).toEqual([
      13, 14, 13,
    ]);
  });

  it("evens out columns and rows", () => {
    const columns = placedIn(arranged(["a", "b"], Arrangement.Columns), AREA);
    expect(columns.get("b")).toMatchObject({ width: 80, x: 80 });
    const rows = placedIn(arranged(["a", "b"], Arrangement.Rows), AREA);
    expect(rows.get("b")).toMatchObject({ height: 20, y: 20 });
  });
});
