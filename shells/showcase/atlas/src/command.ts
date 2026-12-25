// The commands Atlas's keys and `domicile send-shell` run.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { KeyAction } from "@domicile-desktop/sdk/key-action";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import type { ShellCommandHelp } from "@domicile-desktop/sdk/shell-command";

import { Way } from "./placing";

export enum CommandKind {
  Terminal,
  Find,
  Go,
  Web,
  Close,
  Fullscreen,
  Focus,
  Move,
  Back,
  Whole,
  Zoom,
  ActualSize,
  Note,
  Place,
  Visit,
  Messages,
  Lock,
  Volume,
  Mute,
}

export const Command = {
  ActualSize: () => ({ kind: CommandKind.ActualSize as const }),
  /** To the window used before this one. */
  Back: () => ({ kind: CommandKind.Back as const }),
  Close: () => ({ kind: CommandKind.Close as const }),
  Find: () => ({ kind: CommandKind.Find as const }),
  Focus: (way: Way) => ({ kind: CommandKind.Focus as const, way }),
  Fullscreen: () => ({ kind: CommandKind.Fullscreen as const }),
  /** To a square, such as C4, or a place by its name. */
  Go: (to: string) => ({ kind: CommandKind.Go as const, to }),
  Lock: () => ({ kind: CommandKind.Lock as const }),
  Messages: () => ({ kind: CommandKind.Messages as const }),
  Move: (way: Way) => ({ kind: CommandKind.Move as const, way }),
  Mute: () => ({ kind: CommandKind.Mute as const }),
  /** A sticky note in the middle of the view. */
  Note: () => ({ kind: CommandKind.Note as const }),
  /** A name written on the map there. */
  Place: () => ({ kind: CommandKind.Place as const }),
  Terminal: () => ({ kind: CommandKind.Terminal as const }),
  /** To the place written `number`th. */
  Visit: (number: number) => ({ kind: CommandKind.Visit as const, number }),
  /** Up or down, in percent. */
  Volume: (by: number) => ({ by, kind: CommandKind.Volume as const }),
  /** The start page, or what was typed. */
  Web: (typed: string | undefined) => ({
    kind: CommandKind.Web as const,
    typed,
  }),
  /** The whole map, or back to the window. */
  Whole: () => ({ kind: CommandKind.Whole as const }),
  /** `by` times nearer. */
  Zoom: (by: number) => ({ by, kind: CommandKind.Zoom as const }),
};

export type Command = ReturnType<(typeof Command)[keyof typeof Command]>;

const VOLUME_STEP = 5;

const ZOOM_STEP = 1.25;

const WAYS = [
  { keys: ["h", "Left"], name: "left", way: Way.Left },
  { keys: ["j", "Down"], name: "down", way: Way.Down },
  { keys: ["k", "Up"], name: "up", way: Way.Up },
  { keys: ["l", "Right"], name: "right", way: Way.Right },
] as const;

const PLACES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export const ATLAS_KEYS: ShellKeybindings = {
  keybindings: {
    "Meta+0": KeyAction.SendShell(["zoom", "actual"]),
    "Meta+b": KeyAction.SendShell(["web"]),
    "Meta+d": KeyAction.SendShell(["find"]),
    "Meta+Escape": KeyAction.SendShell(["lock"]),
    "Meta+equal": KeyAction.SendShell(["zoom", "in"]),
    "Meta+f": KeyAction.SendShell(["fullscreen"]),
    "Meta+m": KeyAction.SendShell(["messages"]),
    "Meta+minus": KeyAction.SendShell(["zoom", "out"]),
    "Meta+n": KeyAction.SendShell(["note"]),
    "Meta+o": KeyAction.SendShell(["whole-map"]),
    "Meta+p": KeyAction.SendShell(["place"]),
    "Meta+Return": KeyAction.SendShell(["terminal"]),
    "Meta+Tab": KeyAction.SendShell(["back"]),
    "Meta+w": KeyAction.SendShell(["close"]),
    XF86AudioLowerVolume: KeyAction.SendShell(["volume", "down"]),
    XF86AudioMute: KeyAction.SendShell(["volume", "mute"]),
    XF86AudioRaiseVolume: KeyAction.SendShell(["volume", "up"]),
    ...Object.fromEntries(
      WAYS.flatMap(({ keys, name }) =>
        keys.flatMap((key) => [
          [`Meta+${key}`, KeyAction.SendShell(["focus", name])],
          [`Meta+Shift+${key}`, KeyAction.SendShell(["move", name])],
        ]),
      ),
    ),
    ...Object.fromEntries(
      PLACES.map((number) => [
        `Meta+${number}`,
        KeyAction.SendShell(["visit", `${number}`]),
      ]),
    ),
  },
};

export const HELP: readonly ShellCommandHelp[] = [
  { description: "Open a terminal.", usage: "terminal" },
  { description: "Find an app, a window, a place or a square.", usage: "find" },
  {
    description: "Go to a square, such as C4, or a place by its name.",
    usage: "go <square or place>",
  },
  { description: "Open a web page.", usage: "web [<address>]" },
  { description: "Close the window.", usage: "close", window: true },
  {
    description: "Cover the whole screen, or go back.",
    usage: "fullscreen",
    window: true,
  },
  {
    description: "Go to the nearest window that way.",
    usage: "focus left|down|up|right",
  },
  {
    description: "Move the window over the map.",
    usage: "move left|down|up|right",
    window: true,
  },
  { description: "Go to the window used before this one.", usage: "back" },
  { description: "See the whole map, or go back.", usage: "whole-map" },
  { description: "Go nearer or further.", usage: "zoom in|out|actual" },
  { description: "Stick a note on the map.", usage: "note" },
  { description: "Write a name on the map.", usage: "place" },
  { description: "Go to a named place, by number.", usage: "visit 1-9" },
  { description: "Show messages.", usage: "messages" },
  { description: "Change the volume.", usage: "volume up|down|mute" },
  { description: "Lock the desktop.", usage: "lock" },
];

const PLAIN: ReadonlyMap<string, Command> = new Map<string, Command>([
  ["back", Command.Back()],
  ["close", Command.Close()],
  ["find", Command.Find()],
  ["fullscreen", Command.Fullscreen()],
  ["lock", Command.Lock()],
  ["messages", Command.Messages()],
  ["note", Command.Note()],
  ["place", Command.Place()],
  ["terminal", Command.Terminal()],
  ["volume down", Command.Volume(-VOLUME_STEP)],
  ["volume mute", Command.Mute()],
  ["volume up", Command.Volume(VOLUME_STEP)],
  ["whole-map", Command.Whole()],
  ["zoom actual", Command.ActualSize()],
  ["zoom in", Command.Zoom(ZOOM_STEP)],
  ["zoom out", Command.Zoom(1 / ZOOM_STEP)],
  ...WAYS.flatMap(({ name, way }): [string, Command][] => [
    [`focus ${name}`, Command.Focus(way)],
    [`move ${name}`, Command.Move(way)],
  ]),
  ...PLACES.map((number): [string, Command] => [
    `visit ${number}`,
    Command.Visit(number),
  ]),
]);

export const commandOf = (
  words: readonly string[],
): Result<Command, string> => {
  const [name, ...rest] = words;
  const line = words.join(" ");
  const plain = PLAIN.get(line);
  if (plain !== undefined) {
    return Ok(plain);
  } else if (name === "web") {
    return Ok(Command.Web(rest.length === 0 ? undefined : rest.join(" ")));
  } else if (name === "go" && rest.length > 0) {
    return Ok(Command.Go(rest.join(" ")));
  } else {
    return Err(`atlas: no command \`${line}\``);
  }
};
