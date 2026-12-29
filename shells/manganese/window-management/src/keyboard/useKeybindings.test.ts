import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import { KeyAction } from "@domicile-desktop/sdk/key-action";
import { KeymapChoice } from "@domicile-desktop/sdk/keymap-choice";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import type { ShellCommand } from "@domicile-desktop/sdk/shell-command";
import { act, renderHook } from "@testing-library/react";
import { useEffect, useState } from "react";

import { Direction } from "../direction";
import type { WindowAction as Action } from "../window-state";
import { WindowAction, WindowActionKind, windowActedOn } from "../window-state";
import { MediaKey } from "./media-key";
import { Query } from "./query";
import { useKeybindings } from "./useKeybindings";

/** A sample of manganese's bindings. */
const KEYS: ShellKeybindings = {
  keybindings: {
    "Meta+i": KeyAction.SendShell(["assistant", "start"]),
    "Meta+k": KeyAction.SendShell(["keymap", "next"]),
    "Meta+l": KeyAction.SendShell(["focus", "right"]),
    "Meta+m": KeyAction.SendShell(["dictation", "start"]),
    "Meta+n": KeyAction.SendShell(["dictation", "stop"]),
    "Meta+o": KeyAction.SendShell(["overview"]),
    "Meta+Return": KeyAction.SendShell(["terminal"]),
    "Meta+r": KeyAction.Mode("resize"),
    "Meta+Shift+l": KeyAction.SendShell(["move", "right"]),
    "Meta+Shift+Return": KeyAction.SendShell(["lock"]),
    "Meta+space": KeyAction.SendShell(["launcher"]),
    "Meta+t": KeyAction.SendShell(["get-tree"]),
    "Meta+v": KeyAction.SendShell(["clipboard"]),
    "Meta+x": KeyAction.SendShell(["teleport"]),
    "Meta+y": KeyAction.SendShell(["assistant", "stop"]),
    Print: KeyAction.SendShell(["screenshot"]),
    "swipe:4:down": KeyAction.SendShell(["layer", "down"]),
    "swipe:4:up": KeyAction.SendShell(["layer", "up"]),
    XF86AudioRaiseVolume: KeyAction.SendShell(["volume", "up"]),
  },
  modes: {
    resize: { "Meta+l": KeyAction.SendShell(["resize", "grow", "right"]) },
  },
};

/** A fake host whose chord presses and `send-shell` commands a test sends. */
const client = () => {
  const fake = new FakeDesktop();
  const commands = fakeListening<ShellCommand>();
  fake.answer("shell.commands", commands.answer);
  return {
    /** The hook's answers to the commands sent it. */
    answers: () =>
      fake.calls.flatMap(([name, sent, ran]) =>
        name === "shell.answer" ? [{ ran, sent }] : [],
      ),
    domicile: fake.domicile,
    presses: (chord: string) => {
      act(() => {
        fake.press(chord);
      });
    },
    /** Send `command` as `domicile send-shell` does. */
    sends: async (
      command: string,
      {
        agent,
        window,
      }: { agent?: string | undefined; window?: string | undefined } = {},
    ) => {
      await act(async () => {
        commands.say({
          agent,
          complete: false,
          sent: 4,
          window,
          words: command.split(" "),
        });
        await new Promise((done) => setTimeout(done, 0));
      });
    },
  };
};

/** Render the hook over a fake host. */
const bound = (
  launcherOpen = false,
  overviewOpen = false,
  notOpen: readonly string[] = [],
  locked = false,
  keymaps: readonly string[] | undefined = undefined,
) => {
  const { answers, domicile, presses, sends } = client();
  const acted: Action[] = [];
  const modes: string[] = [];
  const reported: string[] = [];
  const asked: Query[] = [];
  const { rerender } = renderHook(
    ({ mode }: { mode: string }) => {
      useKeybindings({
        answer: (query) => {
          asked.push(query);
          return "{}";
        },
        domicile,
        keybindings: KEYS,
        keymaps,
        launcherOpen,
        locked,
        mode,
        onAction: (action) => {
          acted.push(action);
        },
        onModeChanged: (entered) => {
          modes.push(entered);
        },
        openTree: (tree) => ({ notOpen, tree }),
        overviewOpen,
        report: (error) => {
          reported.push(error);
        },
        windowNamed: (name) => (name === "app-3" ? "app:app-3" : undefined),
      });
    },
    { initialProps: { mode: "default" } },
  );
  return {
    acted,
    answers,
    asked,
    modes,
    presses,
    reported,
    rerender,
    sends,
  };
};

describe("useKeybindings", () => {
  it("does what a `send-shell` binding says", () => {
    const { acted, presses } = bound();

    presses("Meta+l");

    expect(acted).toStrictEqual([WindowAction.FocusStepped(Direction.Right)]);
  });

  // The browser sends the next key to whichever window has the keyboard once
  // the press is handled.
  it("has run an action's effects by the time the press returns", () => {
    const fake = new FakeDesktop();
    const effects: string[] = [];
    renderHook(() => {
      const [focused, setFocused] = useState("none");
      useEffect(() => {
        effects.push(focused);
      }, [focused]);
      useKeybindings({
        answer: () => "{}",
        domicile: fake.domicile,
        keybindings: KEYS,
        launcherOpen: false,
        locked: false,
        mode: "default",
        onAction: () => {
          setFocused("right");
        },
        onModeChanged: () => undefined,
        openTree: (tree) => ({ notOpen: [], tree }),
        overviewOpen: false,
        windowNamed: () => undefined,
      });
    });

    act(() => {
      fake.press("Meta+l");
      expect(effects.at(-1)).toBe("right");
    });
  });

  it("works no window behind the launcher while it is up", () => {
    // The launcher is modal, so keys must not act on windows behind it. A
    // screenshot acts on none, and is how the launcher is shot.
    const { acted, presses } = bound(true);

    presses("Meta+l");
    presses("Print");
    presses("Meta+space");

    expect(acted).toStrictEqual([
      WindowAction.ScreenshotTaken(),
      WindowAction.LauncherToggled(),
    ]);
  });

  it("switches layouts, turns the volume and locks while the launcher or the overview is up", () => {
    for (const { acted, presses } of [bound(true), bound(false, true)]) {
      presses("Meta+k");
      presses("XF86AudioRaiseVolume");
      presses("Shift+Meta+Return");

      expect(acted).toStrictEqual([
        WindowAction.KeymapSelected(KeymapChoice.Next()),
        WindowAction.MediaKeyPressed(MediaKey.VolumeUp),
        WindowAction.DeskLocked(),
      ]);
    }
  });

  it("answers only the overview's own keys while it is up, and the hardware keys", () => {
    // The overview is for picking a workspace: a key that opens a window or
    // works one behind it would act on a desk the user cannot see.
    const { acted, presses } = bound(false, true);

    presses("Meta+Return");
    presses("Meta+l");
    presses("Shift+Meta+l");
    presses("XF86AudioRaiseVolume");
    presses("Meta+v");
    presses("Meta+o");
    presses("swipe:4:up");
    presses("swipe:4:down");

    expect(acted).toStrictEqual([
      WindowAction.FocusStepped(Direction.Right),
      WindowAction.WindowStepped(Direction.Right),
      WindowAction.MediaKeyPressed(MediaKey.VolumeUp),
      WindowAction.ClipboardToggled(),
      WindowAction.OverviewToggled(),
      WindowAction.LayerRaised(),
      WindowAction.LayerLowered(),
    ]);
  });

  it("answers only the hardware keys while locked, whatever is open behind", () => {
    for (const { acted, presses } of [
      bound(false, false, [], true),
      bound(true, false, [], true),
      bound(false, true, [], true),
    ]) {
      presses("Meta+l");
      presses("Meta+Return");
      presses("Meta+space");
      presses("Meta+o");
      presses("Print");
      presses("XF86AudioRaiseVolume");

      expect(acted).toStrictEqual([
        WindowAction.MediaKeyPressed(MediaKey.VolumeUp),
      ]);
    }
  });

  it("holds back a command on a named window while locked", async () => {
    const { acted, sends } = bound(false, false, [], true);

    await sends("kill", { window: "app-3" });

    expect(acted).toStrictEqual([]);
  });

  it("lets a dictation end, but not start, behind the launcher and the overview", () => {
    for (const { acted, presses } of [bound(true), bound(false, true)]) {
      presses("Meta+m");
      presses("Meta+n");
      expect(acted).toStrictEqual([WindowAction.DictationStopped()]);
    }
  });

  it("lets a talk to the assistant end, but not start, behind them", () => {
    for (const { acted, presses } of [bound(true), bound(false, true)]) {
      presses("Meta+i");
      presses("Meta+y");
      expect(acted).toStrictEqual([WindowAction.AssistantReleased()]);
    }
  });

  it("says which command it does not know, and does nothing", () => {
    const { acted, reported, presses } = bound();

    presses("Meta+x");

    expect(acted).toStrictEqual([]);
    expect(reported).toStrictEqual(["manganese: no command `teleport`"]);
  });

  it("answers a query without acting, even over the launcher", () => {
    const { acted, asked, presses, reported } = bound(true);

    presses("Meta+t");

    expect(asked).toStrictEqual([Query.Tree]);
    expect(acted).toStrictEqual([]);
    expect(reported).toStrictEqual([]);
  });

  it.each<readonly [string, boolean, boolean]>([
    ["the launcher", true, false],
    ["the overview", false, true],
  ])(
    "loads a tree even over %s, as a script sends it",
    async (_, launcherOpen, overviewOpen) => {
      const { acted, answers, sends } = bound(launcherOpen, overviewOpen);

      await sends('set-tree {"workspaces":[]}');

      expect(acted.map(({ kind }) => kind)).toStrictEqual([
        WindowActionKind.TreeLoaded,
      ]);
      expect(answers()).toStrictEqual([{ ran: Ok("ran"), sent: 4 }]);
    },
  );

  it("answers a tree with the windows it names that are not open", async () => {
    const { acted, answers, sends } = bound(false, false, ["kD3m", "Xy7p"]);

    await sends('set-tree {"workspaces":[]}');

    expect(acted).toHaveLength(1);
    expect(answers()).toStrictEqual([
      { ran: Ok({ output: "not open: kD3m\nnot open: Xy7p" }), sent: 4 },
    ]);
  });

  it("says when a key enters a mode", () => {
    const { modes, presses } = bound();

    presses("Meta+r");

    expect(modes).toStrictEqual(["resize"]);
  });

  it("reads the keys in the mode the desktop is in", () => {
    // Another page may have entered the mode.
    const { acted, modes, rerender, presses } = bound();

    rerender({ mode: "resize" });
    presses("Meta+l");

    expect(acted).toStrictEqual([WindowAction.WindowGrown(Direction.Right)]);
    expect(modes).toStrictEqual([]);
  });

  describe("a command sent to a window", () => {
    it("runs on that window, even over the launcher and the overview", async () => {
      const { acted, answers, sends } = bound(true, true);

      await sends("kill", { window: "app-3" });

      expect(acted).toStrictEqual([
        windowActedOn("app:app-3", WindowAction.WindowKilled()),
      ]);
      expect(answers()).toStrictEqual([{ ran: Ok("ran"), sent: 4 }]);
    });

    it.each([undefined, "agent-3"])(
      "is refused for a window no workspace holds, sent by %p",
      async (agent) => {
        // Run on the focus instead, it would close the user's own window.
        const { acted, answers, sends } = bound();

        await sends("kill", { agent, window: "app-9" });

        expect(acted).toStrictEqual([]);
        expect(answers()).toStrictEqual([
          {
            ran: Err("manganese: no workspace holds window app-9"),
            sent: 4,
          },
        ]);
      },
    );
  });

  describe("an agent's command", () => {
    it("picks the agent's own workspace, not the user's", async () => {
      const { acted, sends } = bound();

      await sends("workspace 7", { agent: "agent-3" });

      expect(acted).toStrictEqual([
        WindowAction.AgentWorkspaceChosen("agent-3", "7"),
      ]);
    });

    it("runs on the window it names", async () => {
      const { acted, sends } = bound();

      await sends("floating toggle", { agent: "agent-3", window: "app-3" });

      expect(acted).toStrictEqual([
        windowActedOn("app:app-3", WindowAction.FloatToggled()),
      ]);
    });

    it("never runs on the user's focus when it names no window", async () => {
      const { acted, answers, sends } = bound();

      await sends("kill", { agent: "agent-3" });

      expect(acted).toStrictEqual([]);
      expect(answers()).toStrictEqual([
        {
          ran: Err(
            "manganese: your seat's keyboard is in no window: name one with --window, or focus_window one first",
          ),
          sent: 4,
        },
      ]);
    });
  });

  it("refuses a keymap the config doesn't have, naming those it does", async () => {
    const { acted, answers, sends } = bound(false, false, [], false, [
      "us",
      "dvp",
    ]);

    await sends("keymap nope");

    expect(acted).toEqual([]);
    expect(answers()).toEqual([
      {
        ran: Err("manganese: no keymap `nope`; the config has `us`, `dvp`"),
        sent: 4,
      },
    ]);
  });

  it("switches to a keymap the config has, and to the next", async () => {
    const { acted, sends } = bound(false, false, [], false, ["us", "dvp"]);

    await sends("keymap dvp");
    await sends("keymap next");

    expect(acted).toEqual([
      WindowAction.KeymapSelected(KeymapChoice.Named("dvp")),
      WindowAction.KeymapSelected(KeymapChoice.Next()),
    ]);
  });
});
