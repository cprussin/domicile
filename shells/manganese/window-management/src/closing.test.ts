import { describe, expect, it } from "bun:test";

import { departed, withClosing } from "./closing";
import type { Placement } from "./placement";
import { leaving, TILED } from "./placement";
import type { Shown } from "./shown";
import { Layout } from "./tree/node";
import { ShellWindow } from "./window";

const TERMINAL = ShellWindow.App("term", "kitty");
const EDITOR = ShellWindow.App("nvim", "nvim");
const MAIL = ShellWindow.App("mail", "mail");
const CHAT = ShellWindow.App("chat", "chat");

const placementOf = (id: string): Placement => ({
  bar: { height: 30, width: 1200, x: 0, y: 32 },
  bare: false,
  behind: undefined,
  depth: 0,
  frame: { height: 800, width: 1200, x: 0, y: 32 },
  id,
  selected: false,
  soleTab: false,
  strip: undefined,
  surface: { height: 770, width: 1200, x: 0, y: 62 },
  tabbed: undefined,
});

const shown = (windows: readonly ShellWindow[], activeId?: string): Shown => ({
  activeId,
  current: "1",
  overview: false,
  placements: windows.map(({ id }) => placementOf(id)),
  scratchpad: [],
  shut: [],
  tabs: [],
  windows,
});

describe("departed", () => {
  it("keeps a window that is no longer open, with the box it had", () => {
    expect(
      departed(shown([TERMINAL, EDITOR]), [EDITOR]).map(
        ({ placement, window }) => [window.title, placement],
      ),
    ).toStrictEqual([
      ["kitty", { ...placementOf(TERMINAL.id), depth: leaving(TILED) }],
    ]);
  });

  // Focus moves on at once, so the bar must keep its old color while it
  // leaves.
  it("remembers whether the keyboard was in it", () => {
    expect(
      departed(shown([TERMINAL, EDITOR], TERMINAL.id), [EDITOR]).map(
        ({ focused }) => focused,
      ),
    ).toStrictEqual([true]);
  });

  // Otherwise the neighbors easing into its space would cover it before it
  // has gone.
  it("is raised above the windows moving into its place", () => {
    expect(
      departed(shown([TERMINAL, EDITOR]), [EDITOR]).map(
        ({ placement }) => placement.depth,
      ),
    ).toStrictEqual([leaving(TILED)]);
  });

  // A float over a closing tiled window must not flash under it.
  it("stays under the windows that were over it", () => {
    const before = shown([TERMINAL, EDITOR]);
    const float = { ...placementOf(TERMINAL.id), depth: 8 };

    expect(
      departed({ ...before, placements: [float] }, [EDITOR]).map(
        ({ placement }) => placement.depth,
      ),
    ).toStrictEqual([leaving(8)]);
  });

  // Once raised, a hidden tab's contents would cover the shown window.
  it("draws only the tab of a window a tab was hiding", () => {
    const before = shown([TERMINAL, EDITOR]);
    const hidden = {
      ...placementOf(TERMINAL.id),
      bare: false,
      behind: placementOf(TERMINAL.id).surface,
      surface: undefined,
    };

    expect(
      departed({ ...before, placements: [hidden] }, [EDITOR]).map(
        ({ placement }) => [placement.behind, placement.surface],
      ),
    ).toStrictEqual([[undefined, undefined]]);
  });

  // A tab collapses about its own middle, not the window's.
  it("turns a closing tab about the tab itself", () => {
    const before = shown([TERMINAL, EDITOR]);
    const tab: Placement = {
      ...placementOf(TERMINAL.id),
      tabbed: Layout.Tabbed,
    };

    expect(
      departed({ ...before, placements: [tab] }, [EDITOR]).map(
        ({ placement }) => [placement.frame, placement.surface],
      ),
    ).toStrictEqual([[tab.bar, tab.surface]]);
  });

  it("remembers the windows ahead of it in the list", () => {
    expect(
      departed(shown([TERMINAL, EDITOR, MAIL]), [TERMINAL, MAIL]).map(
        ({ ahead }) => [...ahead],
      ),
    ).toStrictEqual([[TERMINAL.id]]);
  });

  it("says nothing about the windows that are still open", () => {
    expect(departed(shown([TERMINAL]), [TERMINAL])).toStrictEqual([]);
  });

  // It has no rectangle to animate in.
  it("leaves out a window that was not on screen when it closed", () => {
    expect(
      departed(
        {
          activeId: undefined,
          current: "1",
          overview: false,
          placements: [],
          scratchpad: [],
          shut: [],
          tabs: [],
          windows: [TERMINAL],
        },
        [],
      ),
    ).toStrictEqual([]);
  });
});

// A closing window keeps its place: moving a window in the document is
// slow, and can reload its page.
describe("withClosing", () => {
  it("draws a closing window where it was in the list", () => {
    const closing = departed(shown([TERMINAL, EDITOR, MAIL]), [TERMINAL, MAIL]);

    expect(withClosing([TERMINAL, MAIL], closing)).toStrictEqual([
      TERMINAL,
      EDITOR,
      MAIL,
    ]);
  });

  it("draws two of them where they both were", () => {
    const closing = departed(shown([TERMINAL, EDITOR, MAIL]), [EDITOR]);

    expect(withClosing([EDITOR], closing)).toStrictEqual([
      TERMINAL,
      EDITOR,
      MAIL,
    ]);
  });

  // Every open window drawn out of its place moves in the document, at each
  // close.
  it.each([
    ["the first, then the last", [TERMINAL, CHAT]],
    ["the last, then the first", [CHAT, TERMINAL]],
    ["from the first on", [TERMINAL, EDITOR, MAIL, CHAT]],
    ["from the last back", [CHAT, MAIL, EDITOR, TERMINAL]],
    ["from the middle out", [EDITOR, MAIL, TERMINAL, CHAT]],
  ])("keeps every window in place as they close %s", (_, closes) => {
    expect(drawnThrough(closes)).toStrictEqual(
      closes.map(() => [TERMINAL, EDITOR, MAIL, CHAT]),
    );
  });

  it("keeps the place of one whose neighbor closed later but left first", () => {
    const first = departed(shown([TERMINAL, EDITOR, MAIL]), [TERMINAL, EDITOR]);

    // Another window opened and the terminal closed since.
    expect(withClosing([EDITOR, CHAT], first)).toStrictEqual([
      EDITOR,
      MAIL,
      CHAT,
    ]);
  });
});

/**
 * What is drawn after each of `closes`, one at a time, from four open windows,
 * while none has finished leaving.
 */
const drawnThrough = (
  closes: readonly ShellWindow[],
): readonly (readonly ShellWindow[])[] =>
  closes.map((_, last) => {
    const gone = closes.slice(0, last + 1);
    const closing = gone.flatMap((__, at) =>
      departed(
        shown(without(gone.slice(0, at))),
        without(gone.slice(0, at + 1)),
      ),
    );
    return withClosing(without(gone), closing);
  });

const without = (gone: readonly ShellWindow[]): readonly ShellWindow[] =>
  [TERMINAL, EDITOR, MAIL, CHAT].filter((window) => !gone.includes(window));
