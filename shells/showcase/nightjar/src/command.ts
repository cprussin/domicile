// The commands Nightjar's keys, its prompt and `domicile send-shell` run.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { KeyAction } from "@domicile-desktop/sdk/key-action";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import type { ShellCommandHelp } from "@domicile-desktop/sdk/shell-command";

import { Arrangement, Direction, Split } from "./layout";
import type { PaletteName } from "./look";
import { PALETTES } from "./look";

export enum CommandKind {
  Terminal,
  Prompt,
  Web,
  Close,
  Focus,
  Swap,
  Resize,
  Split,
  Layout,
  Zoom,
  Fullscreen,
  Invert,
  Session,
  Send,
  Top,
  Messages,
  Palette,
  Tint,
  Scanlines,
  Volume,
  Mute,
  Lock,
}

type Plain =
  | CommandKind.Close
  | CommandKind.Fullscreen
  | CommandKind.Invert
  | CommandKind.Lock
  | CommandKind.Messages
  | CommandKind.Mute
  | CommandKind.Prompt
  | CommandKind.Scanlines
  | CommandKind.Terminal
  | CommandKind.Tint
  | CommandKind.Top
  | CommandKind.Zoom;

export type Command =
  | { kind: Plain }
  | {
      kind: CommandKind.Focus | CommandKind.Resize | CommandKind.Swap;
      direction: Direction;
    }
  | { kind: CommandKind.Split; split: Split }
  | { kind: CommandKind.Layout; arrangement: Arrangement }
  | { kind: CommandKind.Send | CommandKind.Session; session: number }
  | { kind: CommandKind.Palette; palette: PaletteName }
  /** Up or down, in percent. */
  | { kind: CommandKind.Volume; by: number }
  /** The start page, or what was typed. */
  | { kind: CommandKind.Web; typed: string | undefined };

const DIRECTIONS = {
  down: Direction.Down,
  left: Direction.Left,
  right: Direction.Right,
  up: Direction.Up,
};

const ARRANGEMENTS = {
  columns: Arrangement.Columns,
  rows: Arrangement.Rows,
  spiral: Arrangement.Spiral,
  tall: Arrangement.Tall,
};

const VOLUME_STEP = 5;

/** Every command but the ones that take a number or an address. */
const COMMANDS: ReadonlyMap<string, Command> = new Map<string, Command>([
  ["terminal", { kind: CommandKind.Terminal }],
  ["prompt", { kind: CommandKind.Prompt }],
  ["close", { kind: CommandKind.Close }],
  ["zoom", { kind: CommandKind.Zoom }],
  ["fullscreen", { kind: CommandKind.Fullscreen }],
  ["invert", { kind: CommandKind.Invert }],
  ["top", { kind: CommandKind.Top }],
  ["messages", { kind: CommandKind.Messages }],
  ["tint", { kind: CommandKind.Tint }],
  ["scanlines", { kind: CommandKind.Scanlines }],
  ["lock", { kind: CommandKind.Lock }],
  ["split beside", { kind: CommandKind.Split, split: Split.Beside }],
  ["split below", { kind: CommandKind.Split, split: Split.Below }],
  ["volume up", { by: VOLUME_STEP, kind: CommandKind.Volume }],
  ["volume down", { by: -VOLUME_STEP, kind: CommandKind.Volume }],
  ["volume mute", { kind: CommandKind.Mute }],
  ...Object.entries(ARRANGEMENTS).map(
    ([name, arrangement]) =>
      [`layout ${name}`, { arrangement, kind: CommandKind.Layout }] as const,
  ),
  ...PALETTES.map(
    (palette) =>
      [`palette ${palette}`, { kind: CommandKind.Palette, palette }] as const,
  ),
  ...Object.entries(DIRECTIONS).flatMap(
    ([name, direction]) =>
      [
        [`focus ${name}`, { direction, kind: CommandKind.Focus }],
        [`swap ${name}`, { direction, kind: CommandKind.Swap }],
        [`resize ${name}`, { direction, kind: CommandKind.Resize }],
      ] as const,
  ),
]);

/** What the prompt completes. */
export const PHRASES: readonly string[] = [...COMMANDS.keys()].filter(
  (words) => words !== "prompt",
);

export const HELP: readonly ShellCommandHelp[] = [
  { description: "Open a terminal.", usage: "terminal" },
  { description: "Type a command, or what to open.", usage: "prompt" },
  { description: "Open a web page.", usage: "web [<address>]" },
  { description: "Close the window.", usage: "close", window: true },
  { description: "Go to the next pane.", usage: "focus left|down|up|right" },
  {
    description: "Trade places with the next pane.",
    usage: "swap left|down|up|right",
    window: true,
  },
  {
    description: "Move the pane's edge.",
    usage: "resize left|down|up|right",
    window: true,
  },
  {
    description: "Say where the next window opens.",
    usage: "split beside|below",
  },
  {
    description: "Lay the session's panes out again.",
    usage: `layout ${Object.keys(ARRANGEMENTS).join("|")}`,
  },
  { description: "Show one pane alone, or all.", usage: "zoom", window: true },
  {
    description: "Cover the whole screen, or go back.",
    usage: "fullscreen",
    window: true,
  },
  {
    description: "Swap the window's light and dark.",
    usage: "invert",
    window: true,
  },
  { description: "Go to a session, 1 to 9.", usage: "session <number>" },
  {
    description: "Send the window to a session, 1 to 9.",
    usage: "send <number>",
    window: true,
  },
  { description: "Show what the desk is using.", usage: "top" },
  { description: "Show notifications.", usage: "messages" },
  { description: "Change the colors.", usage: `palette ${PALETTES.join("|")}` },
  { description: "Draw apps in the palette, or not.", usage: "tint" },
  { description: "Draw a tube's lines, or not.", usage: "scanlines" },
  { description: "Change the volume.", usage: "volume up|down|mute" },
  { description: "Lock the desktop.", usage: "lock" },
];

const SESSIONS = Array.from({ length: 9 }, (_, index) => index + 1);

const HJKL = [
  ["h", "left"],
  ["j", "down"],
  ["k", "up"],
  ["l", "right"],
] as const;

export const NIGHTJAR_KEYS: ShellKeybindings = {
  keybindings: {
    "Meta+b": KeyAction.SendShell(["web"]),
    "Meta+d": KeyAction.SendShell(["prompt"]),
    "Meta+Escape": KeyAction.SendShell(["lock"]),
    "Meta+f": KeyAction.SendShell(["fullscreen"]),
    "Meta+i": KeyAction.SendShell(["invert"]),
    "Meta+m": KeyAction.SendShell(["messages"]),
    "Meta+Return": KeyAction.SendShell(["terminal"]),
    "Meta+s": KeyAction.SendShell(["split", "below"]),
    "Meta+t": KeyAction.SendShell(["top"]),
    "Meta+v": KeyAction.SendShell(["split", "beside"]),
    "Meta+w": KeyAction.SendShell(["close"]),
    "Meta+z": KeyAction.SendShell(["zoom"]),
    XF86AudioLowerVolume: KeyAction.SendShell(["volume", "down"]),
    XF86AudioMute: KeyAction.SendShell(["volume", "mute"]),
    XF86AudioRaiseVolume: KeyAction.SendShell(["volume", "up"]),
    ...Object.fromEntries(
      HJKL.flatMap(([key, way]) => [
        [`Meta+${key}`, KeyAction.SendShell(["focus", way])],
        [`Meta+Shift+${key}`, KeyAction.SendShell(["swap", way])],
        [`Meta+Control+${key}`, KeyAction.SendShell(["resize", way])],
      ]),
    ),
    ...Object.fromEntries(
      SESSIONS.flatMap((session) => [
        [`Meta+${session}`, KeyAction.SendShell(["session", `${session}`])],
        [
          `Meta+Control+${session}`,
          KeyAction.SendShell(["send", `${session}`]),
        ],
      ]),
    ),
  },
};

export const commandOf = (
  words: readonly string[],
): Result<Command, string> => {
  const line = words.join(" ");
  const [name, argument] = words;
  const plain = COMMANDS.get(line);
  const session = SESSIONS.find((each) => `${each}` === argument);
  if (plain !== undefined) {
    return Ok(plain);
  } else if (name === "web") {
    return Ok({
      kind: CommandKind.Web,
      typed: words.slice(1).join(" ") || undefined,
    });
  } else if (session !== undefined && name === "session") {
    return Ok({ kind: CommandKind.Session, session });
  } else if (session !== undefined && name === "send") {
    return Ok({ kind: CommandKind.Send, session });
  } else {
    return Err(`nightjar: no command \`${line}\``);
  }
};
