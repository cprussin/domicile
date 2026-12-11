import { describe, expect, it } from "bun:test";

import { deskKeys, matching } from "./desk-keys";

const COMMANDS = [
  { description: "Move focus.", usage: "focus left|right|up|down" },
  {
    description: "Focus the parent or child container.",
    usage: "focus parent|child",
  },
  {
    description: "Fullscreen the window.",
    usage: "fullscreen toggle [global]",
  },
  { description: "Show a workspace.", usage: "workspace <name>" },
].map((command) => ({ ...command, agent: undefined, window: undefined }));

const binding = (chord: string, action: string, mode = "default") => ({
  action,
  chord,
  mode,
});

const describedAs = (...actions: string[]) =>
  deskKeys({
    bindings: actions.map((action) => binding("Meta+x", action)),
    commands: COMMANDS,
  }).map(({ description }) => description);

describe(deskKeys, () => {
  it("describes a command by the usage all its words fit", () => {
    expect(
      describedAs("send-shell focus left", "send-shell focus parent"),
    ).toStrictEqual(["Move focus.", "Focus the parent or child container."]);
  });

  it("fits an optional word and a placeholder", () => {
    expect(
      describedAs(
        "send-shell fullscreen toggle",
        "send-shell fullscreen toggle global",
        "send-shell workspace 3",
      ),
    ).toStrictEqual([
      "Fullscreen the window.",
      "Fullscreen the window.",
      "Show a workspace.",
    ]);
  });

  it("describes no exec, mode, hold or command the shell does not describe", () => {
    expect(
      describedAs(
        "exec foot",
        "mode resize",
        "hold send-shell focus left / send-shell focus right",
        "send-shell focus sideways",
        "send-shell fullscreen",
      ),
    ).toStrictEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("flags a chord bound to two actions in one mode on both rows", () => {
    expect(
      deskKeys({
        bindings: [
          binding("Meta+Return", "exec foot"),
          binding("Meta+Return", "send-shell terminal"),
          binding("Meta+Return", "mode default", "resize"),
        ],
        commands: [],
      }),
    ).toStrictEqual([
      {
        action: "exec foot",
        chord: "Meta+Return",
        clashes: ["send-shell terminal"],
        description: undefined,
        mode: "default",
      },
      {
        action: "send-shell terminal",
        chord: "Meta+Return",
        clashes: ["exec foot"],
        description: undefined,
        mode: "default",
      },
      {
        action: "mode default",
        chord: "Meta+Return",
        clashes: [],
        description: undefined,
        mode: "resize",
      },
    ]);
  });
});

describe(matching, () => {
  const KEYS = deskKeys({
    bindings: [
      binding("Meta+Return", "exec foot"),
      binding("Meta+h", "send-shell focus left"),
      binding("Escape", "mode default", "resize"),
    ],
    commands: COMMANDS,
  });

  const found = (search: string) =>
    matching(KEYS, search).map(({ action }) => action);

  it("finds keys by chord, description, action or mode, ignoring case", () => {
    expect(found("meta+return")).toStrictEqual(["exec foot"]);
    expect(found("move FOCUS")).toStrictEqual(["send-shell focus left"]);
    expect(found("exec")).toStrictEqual(["exec foot"]);
    expect(found("RESIZE")).toStrictEqual(["mode default"]);
  });

  it("keeps every key for an empty or blank search", () => {
    expect(found("")).toStrictEqual([
      "exec foot",
      "send-shell focus left",
      "mode default",
    ]);
    expect(found("   ")).toStrictEqual(found(""));
  });
});
