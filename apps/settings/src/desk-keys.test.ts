import { describe, expect, it } from "bun:test";

import { deskKeys, HolderKind, matching } from "./desk-keys";
import type { DeskKeys, ExtensionCommand, InstalledExtension } from "./host";

const shellKey = (
  chord: string,
  action: string,
  description?: string,
  mode = "default",
): DeskKeys["shell"][number] => ({ action, chord, description, mode });

const command = (
  keys: string,
  description: string,
  blocked?: ExtensionCommand["blocked"],
): ExtensionCommand => ({ blocked, description, keys, name: "command" });

const extension = (
  name: string,
  commands: ExtensionCommand[],
  enabled = true,
): InstalledExtension => ({
  commands,
  description: "",
  enabled,
  icon: undefined,
  id: name.toLowerCase(),
  name,
  optionsUrl: undefined,
  settings: {},
  version: "1.0",
});

const listed = (
  shell: DeskKeys["shell"],
  extensions: InstalledExtension[] = [],
  apps: DeskKeys["apps"] = [],
) => deskKeys({ apps, shell }, extensions);

/** What each key says of its clashes, by its title. */
const clashes = (...args: Parameters<typeof listed>) =>
  Object.fromEntries(
    listed(...args).map(({ clashes: said, title }) => [title, said]),
  );

describe(deskKeys, () => {
  it("titles the shell's keys by what they do, with the command under it", () => {
    expect(
      listed([
        shellKey(
          "Meta+h",
          "send-shell focus left",
          "Move focus. An agent moves its own.",
        ),
        shellKey("Meta+x", "send-shell mystery"),
        shellKey("Meta+m", "exec rhythmbox"),
        shellKey("Meta+r", "mode resize"),
        shellKey("Escape", "mode default", undefined, "resize"),
        shellKey(
          "Meta+q",
          "hold send-shell peek / send-shell unpeek",
          "Peek at the desktop.",
        ),
      ]).map(({ detail, title }) => [title, detail]),
    ).toStrictEqual([
      ["Move focus", "focus left"],
      ["mystery", undefined],
      ["Run rhythmbox", undefined],
      ["Start resize mode", undefined],
      ["Back to the usual keys", undefined],
      ["Peek at the desktop", "peek, until let go"],
    ]);
  });

  it("lists enabled extensions' commands that have keys, or were refused some", () => {
    const blocked = { holder: "the desktop", keys: "Ctrl+T" };
    expect(
      listed(
        [],
        [
          extension("Bitwarden", [
            command("Ctrl+Shift+L", "Fill in"),
            command("", "Generate"),
            { ...command("Alt+B", ""), name: "_execute_action" },
          ]),
          extension("Tabs", [command("", "New tab", blocked)]),
          extension("Off", [command("Alt+O", "Nothing")], false),
        ],
      ).map(({ chord, holder, title }) => [
        holder.kind === HolderKind.Extension && holder.name,
        title,
        chord.shown,
      ]),
    ).toStrictEqual([
      ["Bitwarden", "Fill in", "Ctrl+Shift+L"],
      ["Bitwarden", "Activate the extension", "Alt+B"],
      ["Tabs", "New tab", "Ctrl+T"],
    ]);
  });

  it("flags a desktop chord that hides an extension's keys, in any mode", () => {
    for (const mode of ["default", "resize"]) {
      expect(
        clashes(
          [shellKey("Ctrl+Shift+l", "exec foot", undefined, mode)],
          [extension("Bitwarden", [command("Ctrl+Shift+L", "Fill in")])],
        ),
      ).toStrictEqual({
        "Fill in": ["Taken by the desktop: Run foot"],
        "Run foot": ["Keeps these keys from Bitwarden: Fill in"],
      });
    }
  });

  it("flags an extension's command whose keys the shell reserves", () => {
    expect(
      clashes(
        [],
        [
          extension("Tabs", [
            command("", "New tab", { holder: "the desktop", keys: "Ctrl+T" }),
          ]),
        ],
      ),
    ).toStrictEqual({ "New tab": ["Taken by the desktop"] });
  });

  it("flags an app's shortcut the shell binds too: both run", () => {
    expect(
      clashes(
        [shellKey("Ctrl+Alt+m", "send-shell mic mute", "Mute the mic.")],
        [],
        [{ app: "Zoom", chord: "Ctrl+Alt+m", description: "Mute" }],
      ),
    ).toStrictEqual({
      Mute: ["Also runs the desktop: Mute the mic"],
      "Mute the mic": ["Also runs Zoom: Mute"],
    });
  });

  it("flags an app's shortcut that hides an extension's keys", () => {
    expect(
      clashes(
        [],
        [extension("Bitwarden", [command("Ctrl+Shift+L", "Fill in")])],
        [{ app: "Zoom", chord: "Ctrl+Shift+l", description: "Mute" }],
      ),
    ).toStrictEqual({
      "Fill in": ["Taken by Zoom: Mute"],
      Mute: ["Keeps these keys from Bitwarden: Fill in"],
    });
  });

  it("flags keys one extension wants and another has", () => {
    expect(
      clashes(
        [],
        [
          extension("Bitwarden", [command("Alt+Shift+T", "Fill in")]),
          extension("Tabs", [
            command("", "Sort", {
              holder: "Bitwarden: Fill in",
              keys: "Alt+Shift+T",
            }),
          ]),
        ],
      ),
    ).toStrictEqual({
      "Fill in": ["Also wanted by Tabs: Sort"],
      Sort: ["Taken by Bitwarden: Fill in"],
    });
  });

  it("says that a media key runs every extension that asks for it", () => {
    expect(
      clashes(
        [],
        [
          extension("Tunes", [command("MediaPlayPause", "Play")]),
          extension("Radio", [command("MediaPlayPause", "Tune in")]),
        ],
      ),
    ).toStrictEqual({
      Play: ["Also runs Radio: Tune in"],
      "Tune in": ["Also runs Tunes: Play"],
    });
  });

  it("lets modes of the shell share a chord, but not two pages one mode", () => {
    expect(
      clashes([
        shellKey("Meta+l", "exec a"),
        shellKey("Meta+l", "exec b"),
        shellKey("Meta+l", "exec c", undefined, "resize"),
      ]),
    ).toStrictEqual({
      "Run a": ["Also runs the desktop: Run b"],
      "Run b": ["Also runs the desktop: Run a"],
      "Run c": [],
    });
  });
});

describe(matching, () => {
  const KEYS = listed(
    [
      shellKey("Shift+Meta+h", "send-shell move left", "Move the window."),
      shellKey("Meta+Return", "send-shell terminal", "Open the terminal."),
      shellKey("Escape", "mode default", undefined, "resize"),
    ],
    [extension("Bitwarden", [command("Ctrl+Shift+L", "Fill in")])],
    [{ app: "Zoom", chord: "Ctrl+Alt+m", description: "Mute" }],
  );
  const found = (search: string) =>
    matching(KEYS, search).map(({ title }) => title);

  it("finds keys by words of what they do, their command, mode or holder", () => {
    expect(found("WINDOW move")).toStrictEqual(["Move the window"]);
    expect(found("move left")).toStrictEqual(["Move the window"]);
    expect(found("resize")).toStrictEqual(["Back to the usual keys"]);
    expect(found("bitwarden")).toStrictEqual(["Fill in"]);
    expect(found("zoom")).toStrictEqual(["Mute"]);
  });

  it("finds keys by chord, in any order and as it is typed", () => {
    expect(found("shift+meta+h")).toStrictEqual(["Move the window"]);
    expect(found("Meta+Shift")).toStrictEqual(["Move the window"]);
    expect(found("super+")).toStrictEqual([
      "Move the window",
      "Open the terminal",
    ]);
    expect(found("meta+ent")).toStrictEqual(["Open the terminal"]);
    expect(found("meta+return")).toStrictEqual(["Open the terminal"]);
  });

  it("keeps every key for a blank search", () => {
    expect(found("  ")).toHaveLength(5);
  });
});
