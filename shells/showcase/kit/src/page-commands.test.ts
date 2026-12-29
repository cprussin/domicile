import { describe, expect, it } from "bun:test";
import { BrowserCommand } from "@domicile-desktop/manganese-browser/browser-command";

import { runPageCommand } from "./page-commands";

const page = (zoom = 1) => {
  const calls: unknown[][] = [];
  const called =
    (name: string) =>
    (...of: unknown[]) => {
      calls.push([name, ...of]);
    };
  return {
    calls,
    view: {
      goBack: called("goBack"),
      goForward: called("goForward"),
      inspect: called("inspect"),
      print: called("print"),
      reload: called("reload"),
      reloadIgnoringCache: called("reloadIgnoringCache"),
      savePage: called("savePage"),
      setZoom: called("setZoom"),
      zoom,
    },
  };
};

describe("runPageCommand", () => {
  it("runs what the page's element does itself", () => {
    const { calls, view } = page();
    for (const command of [
      BrowserCommand.Back,
      BrowserCommand.Forward,
      BrowserCommand.Reload,
      BrowserCommand.ReloadIgnoringCache,
      BrowserCommand.ZoomIn,
      BrowserCommand.ZoomReset,
    ]) {
      expect(runPageCommand(view, command)).toBe(true);
    }
    expect(calls).toEqual([
      ["goBack"],
      ["goForward"],
      ["reload"],
      ["reloadIgnoringCache"],
      ["setZoom", 1.1],
      ["setZoom", 1],
    ]);
  });

  it("leaves the shell what the shell draws", () => {
    const { calls, view } = page();
    expect(runPageCommand(view, BrowserCommand.FocusAddress)).toBe(false);
    expect(runPageCommand(view, BrowserCommand.Find)).toBe(false);
    expect(runPageCommand(view, BrowserCommand.Fullscreen)).toBe(false);
    expect(calls).toEqual([]);
  });
});
