import { describe, expect, it } from "bun:test";

import { Direction } from "../direction";
import { Beside, droppedOn } from "./drop";
import { grouped } from "./grouped";
import type { Container } from "./node";
import { Layout, LayoutNode } from "./node";
import { separated } from "./separate";
import type { Tiling } from "./tiling";
import { focusedIdOf, withFocusOn } from "./tiling";

const strip = (...ids: readonly string[]): Container =>
  LayoutNode.Container(
    Layout.Tabbed,
    ids.map((id) => LayoutNode.Window(id)),
  );

/** `root` with window `focused` focused. */
const tiled = (root: Container, focused: string): Tiling =>
  withFocusOn({ depth: 0, root }, focused);

/** Tabs [docs | terminal] and mail, with window `focused` focused. */
const pairAndMail = (focused: string): Tiling =>
  tiled(
    LayoutNode.Container(Layout.Tabbed, [
      LayoutNode.Container(Layout.SplitH, [strip("docs"), strip("terminal")]),
      LayoutNode.Window("mail"),
    ]),
    focused,
  );

describe("separating a group into tabs", () => {
  it("puts both sides in the group's place, in the order shown", () => {
    const tiling = tiled(
      LayoutNode.Container(Layout.Tabbed, [
        LayoutNode.Window("news"),
        LayoutNode.Container(Layout.SplitH, [strip("docs"), strip("terminal")]),
        LayoutNode.Window("mail"),
      ]),
      "terminal",
    );

    const after = separated(tiling, { id: "terminal", up: 2 });

    expect(after.root).toMatchObject({
      children: [
        { id: "news" },
        { id: "docs" },
        { id: "terminal" },
        { id: "mail" },
      ],
      focused: 2,
      layout: Layout.Tabbed,
    });
    expect(focusedIdOf(after)).toBe("terminal");
    expect(after.depth).toBe(1);
  });

  it("leaves another open tab open", () => {
    const after = separated(pairAndMail("mail"), { id: "docs", up: 2 });

    expect(after.root).toMatchObject({
      children: [{ id: "docs" }, { id: "terminal" }, { id: "mail" }],
      focused: 2,
    });
    expect(focusedIdOf(after)).toBe("mail");
  });

  it("undoes a split of the only two tabs", () => {
    const tiling = tiled(strip("docs", "terminal"), "docs");
    const pair = grouped(
      droppedOn(
        tiling,
        { id: "terminal", up: 0 },
        { id: "docs", up: 0 },
        Direction.Right,
        Beside.Apart,
      ),
    );
    expect(pair.root).toMatchObject({
      children: [{ layout: Layout.SplitH }],
      layout: Layout.Tabbed,
    });

    expect(separated(pair, { id: "terminal", up: 2 }).root).toMatchObject({
      children: [{ id: "docs" }, { id: "terminal" }],
      focused: 1,
    });
  });

  it("frees every tab of each side, and of a group of tabs", () => {
    const sides = tiled(
      LayoutNode.Container(Layout.Tabbed, [
        LayoutNode.Container(Layout.SplitV, [strip("a", "b"), strip("c")]),
        LayoutNode.Window("d"),
      ]),
      "b",
    );
    const nested = tiled(
      LayoutNode.Container(Layout.Tabbed, [
        strip("a", "b", "c"),
        LayoutNode.Window("d"),
      ]),
      "b",
    );

    for (const [tiling, up] of [
      [sides, 2],
      [nested, 1],
    ] as const) {
      expect(separated(tiling, { id: "b", up }).root).toMatchObject({
        children: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
        focused: 1,
      });
    }
  });

  it("keeps a split inside one side together", () => {
    const tiling = tiled(
      LayoutNode.Container(Layout.Tabbed, [
        LayoutNode.Container(Layout.SplitH, [
          strip("a"),
          LayoutNode.Container(Layout.SplitV, [strip("b"), strip("c")]),
        ]),
      ]),
      "c",
    );

    expect(separated(tiling, { id: "c", up: 3 }).root).toMatchObject({
      children: [{ id: "a" }, { layout: Layout.SplitV }],
      focused: 1,
    });
  });

  it("changes nothing for what is not a group in a strip", () => {
    const tiling = pairAndMail("docs");

    expect(separated(tiling, { id: "mail", up: 0 })).toBe(tiling);
    expect(separated(tiling, { id: "docs", up: 1 })).toBe(tiling);
    expect(separated(tiling, { id: "docs", up: 3 })).toBe(tiling);
  });
});
