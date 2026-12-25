// The commands Stipple's keys and `domicile send-shell` run.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { KeyAction } from "@domicile-desktop/sdk/key-action";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import type { ShellCommandHelp } from "@domicile-desktop/sdk/shell-command";

import type { Shades } from "./look";
import { SHADES } from "./look";

export enum CommandKind {
  Terminal,
  Find,
  Web,
  Close,
  Zoom,
  Shade,
  Fullscreen,
  Step,
  Look,
  Lock,
  Volume,
  Mute,
}

export const Command = {
  Close: () => ({ kind: CommandKind.Close as const }),
  Find: () => ({ kind: CommandKind.Find as const }),
  Fullscreen: () => ({ kind: CommandKind.Fullscreen as const }),
  Lock: () => ({ kind: CommandKind.Lock as const }),
  Look: (shades: Shades) => ({ kind: CommandKind.Look as const, shades }),
  Mute: () => ({ kind: CommandKind.Mute as const }),
  Shade: () => ({ kind: CommandKind.Shade as const }),
  /** To the window opened after the active one, or before it. */
  Step: (by: 1 | -1) => ({ by, kind: CommandKind.Step as const }),
  Terminal: () => ({ kind: CommandKind.Terminal as const }),
  /** Up or down, in percent. */
  Volume: (by: number) => ({ by, kind: CommandKind.Volume as const }),
  /** The start page, or what was typed. */
  Web: (typed: string | undefined) => ({
    kind: CommandKind.Web as const,
    typed,
  }),
  Zoom: () => ({ kind: CommandKind.Zoom as const }),
};

export type Command = ReturnType<(typeof Command)[keyof typeof Command]>;

/** The commands that act on a window. */
export type WindowCommand = Extract<
  Command,
  {
    kind:
      | CommandKind.Close
      | CommandKind.Fullscreen
      | CommandKind.Shade
      | CommandKind.Zoom;
  }
>;

const VOLUME_STEP = 5;

export const STIPPLE_KEYS: ShellKeybindings = {
  keybindings: {
    "Meta+b": KeyAction.SendShell(["web"]),
    "Meta+d": KeyAction.SendShell(["find"]),
    "Meta+f": KeyAction.SendShell(["fullscreen"]),
    "Meta+l": KeyAction.SendShell(["lock"]),
    "Meta+m": KeyAction.SendShell(["zoom"]),
    "Meta+Return": KeyAction.SendShell(["terminal"]),
    "Meta+Shift+Tab": KeyAction.SendShell(["window", "previous"]),
    "Meta+s": KeyAction.SendShell(["shade"]),
    "Meta+Tab": KeyAction.SendShell(["window", "next"]),
    "Meta+w": KeyAction.SendShell(["close"]),
    XF86AudioLowerVolume: KeyAction.SendShell(["volume", "down"]),
    XF86AudioMute: KeyAction.SendShell(["volume", "mute"]),
    XF86AudioRaiseVolume: KeyAction.SendShell(["volume", "up"]),
  },
};

export const COMMANDS: readonly ShellCommandHelp[] = [
  { description: "Open a terminal.", usage: "terminal" },
  { description: "Find an application to open.", usage: "find" },
  { description: "Open a web page.", usage: "web [<address>]" },
  { description: "Close the window.", usage: "close", window: true },
  { description: "Fill the screen, or go back.", usage: "zoom", window: true },
  {
    description: "Roll the window up to its title bar, or down again.",
    usage: "shade",
    window: true,
  },
  {
    description: "Cover the whole screen, or go back.",
    usage: "fullscreen",
    window: true,
  },
  { description: "Go to another window.", usage: "window next|previous" },
  {
    description: "Draw apps in black and white, grays or color.",
    usage: `look ${SHADES.join("|")}`,
  },
  { description: "Change the volume.", usage: "volume up|down|mute" },
  { description: "Lock the desktop.", usage: "lock" },
];

export const commandOf = (
  words: readonly string[],
): Result<Command, string> => {
  const [name, argument] = words;
  const shades = SHADES.find((each) => each === argument);
  switch (`${name ?? ""} ${argument ?? ""}`.trim()) {
    case "terminal": {
      return Ok(Command.Terminal());
    }
    case "find": {
      return Ok(Command.Find());
    }
    case "close": {
      return Ok(Command.Close());
    }
    case "zoom": {
      return Ok(Command.Zoom());
    }
    case "shade": {
      return Ok(Command.Shade());
    }
    case "fullscreen": {
      return Ok(Command.Fullscreen());
    }
    case "lock": {
      return Ok(Command.Lock());
    }
    case "window next": {
      return Ok(Command.Step(1));
    }
    case "window previous": {
      return Ok(Command.Step(-1));
    }
    case "volume up": {
      return Ok(Command.Volume(VOLUME_STEP));
    }
    case "volume down": {
      return Ok(Command.Volume(-VOLUME_STEP));
    }
    case "volume mute": {
      return Ok(Command.Mute());
    }
    default: {
      if (name === "web") {
        return Ok(Command.Web(words.slice(1).join(" ") || undefined));
      } else if (name === "look" && shades !== undefined) {
        return Ok(Command.Look(shades));
      } else {
        return Err(`stipple: no command \`${words.join(" ")}\``);
      }
    }
  }
};
