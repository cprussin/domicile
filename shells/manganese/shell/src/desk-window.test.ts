import { describe, expect, it } from "bun:test";
import { DeskWindowKind } from "@domicile-desktop/manganese-assistant/desk-window";
import { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import { deskWindowOf, shellIdOf } from "./desk-window";

const browser = (isPrivate: boolean) =>
  ShellWindow.Browser(
    "7",
    "https://mail.domicile-desktop.com/",
    "Mail",
    undefined,
    isPrivate,
    false,
  );

describe(deskWindowOf, () => {
  it("knows a window by the desktop's own id", () => {
    expect(deskWindowOf(browser(false))).toEqual({
      id: "7",
      kind: DeskWindowKind.Browser,
      title: "Mail",
    });
    expect(deskWindowOf(ShellWindow.App("term-1", "Terminal"))).toEqual({
      id: "term-1",
      kind: DeskWindowKind.App,
      title: "Terminal",
    });
  });

  it("leaves out a private window, which the assistant never sees", () => {
    expect(deskWindowOf(browser(true))).toBeUndefined();
  });
});

describe(shellIdOf, () => {
  it("finds the shell's window again", () => {
    for (const window of [browser(false), ShellWindow.App("7", "Terminal")]) {
      const known = deskWindowOf(window);
      expect(known === undefined ? undefined : shellIdOf(known)).toBe(
        window.id,
      );
    }
  });
});
