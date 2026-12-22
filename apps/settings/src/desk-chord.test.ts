import { describe, expect, it } from "bun:test";

import { deskChord } from "./desk-chord";

const shown = (written: string) => deskChord(written).shown;

describe(deskChord, () => {
  it("is one chord however the shell and an extension spell it", () => {
    const same = (shell: string, extension: string) => {
      expect(deskChord(extension).spelled).toBe(deskChord(shell).spelled);
    };
    same("Ctrl+Shift+l", "Ctrl+Shift+L");
    same("Alt+Page_Up", "Alt+PageUp");
    same("Alt+Prior", "Alt+PageUp");
    same("Ctrl+comma", "Ctrl+Comma");
    same("XF86AudioPlay", "MediaPlayPause");
  });

  it("shows keys as keyboards label them, Meta first", () => {
    expect(shown("Shift+Meta+h")).toBe("Meta+Shift+H");
    expect(shown("Meta+Return")).toBe("Meta+Enter");
    expect(shown("Meta+minus")).toBe("Meta+Minus");
    expect(shown("Meta+parenleft")).toBe("Meta+(");
    expect(shown("Alt+Page_Up")).toBe("Alt+Page Up");
    expect(shown("Print")).toBe("Print Screen");
    expect(shown("XF86AudioRaiseVolume")).toBe("Volume up");
    expect(shown("Meta+F5")).toBe("Meta+F5");
  });

  it("shows a keysym it has no label for by its name", () => {
    expect(shown("Meta+Greek_alpha")).toBe("Meta+Greek_alpha");
  });

  it("says that a modifier alone is tapped", () => {
    expect(shown("Meta")).toBe("Meta tapped alone");
  });

  it("says gestures in words", () => {
    expect(shown("swipe:3:left")).toBe("Three-finger swipe left");
    expect(shown("swipe:3:down+left")).toBe("Three-finger swipe down and left");
    expect(shown("pinch:4:inward")).toBe("Four-finger pinch in");
    expect(shown("pinch:3:outward")).toBe("Three-finger pinch out");
    expect(shown("pinch:3:clockwise")).toBe("Three-finger turn clockwise");
    expect(shown("hold:6")).toBe("6-finger hold");
    expect(shown("swipe")).toBe("Swipe with three or more fingers");
    expect(shown("edge:left")).toBe("Swipe in from the left edge");
    expect(shown("edge")).toBe("Swipe in from any edge");
  });
});
