// A key or gesture on the desk, spelled one way whoever holds it: the shell
// and apps write xkb keysyms (`Ctrl+Shift+l`), and extensions Chrome's names
// (`Ctrl+Shift+L`, `MediaPlayPause`).

import type { GestureDirection } from "@domicile-desktop/sdk/gesture-binding";
import { isGesture, parseGesture } from "@domicile-desktop/sdk/gesture-binding";
import { spelled } from "@domicile-desktop/sdk/own-keybindings";

/** A chord, gesture or edge swipe. */
export type DeskChord = {
  /** Its one spelling, which two holders of the same keys share. */
  spelled: string;
  /** As a person reads it: `Meta+Shift+H`, `Three-finger swipe left`. */
  shown: string;
};

/** The chord `written` by the shell, an app or an extension. */
export const deskChord = (written: string): DeskChord => {
  if (isGesture(written)) {
    return { shown: shownGesture(written), spelled: written };
  } else {
    const parts = spelled(written).split("+");
    const key = keysymOf(parts.at(-1) ?? "");
    const modifiers = parts.slice(0, -1);
    return {
      shown:
        modifiers.length === 0 && MODIFIERS.includes(key)
          ? `${key} tapped alone`
          : [
              ...MODIFIERS.filter((modifier) => modifiers.includes(modifier)),
              shownKey(key),
            ].join("+"),
      spelled: [...modifiers, key].join("+"),
    };
  }
};

/** Every modifier, in the order a chord shows them. */
const MODIFIERS: readonly string[] = ["Meta", "Ctrl", "Alt", "Shift"];

/**
 * The keysym of each key that Chrome names otherwise, and of a keysym with two
 * names.
 */
const KEYSYMS: ReadonlyMap<string, string> = new Map([
  ["Comma", "comma"],
  ["MediaNextTrack", "XF86AudioNext"],
  ["MediaPlayPause", "XF86AudioPlay"],
  ["MediaPrevTrack", "XF86AudioPrev"],
  ["MediaStop", "XF86AudioStop"],
  ["Next", "Page_Down"],
  ["PageDown", "Page_Down"],
  ["PageUp", "Page_Up"],
  ["Period", "period"],
  ["Prior", "Page_Up"],
  ["Space", "space"],
]);

/** `key` as xkb names it, a letter in lowercase: Shift is its own part. */
const keysymOf = (key: string): string =>
  /^[A-Z]$/.test(key) ? key.toLowerCase() : (KEYSYMS.get(key) ?? key);

/** What a keyboard's keys say, for keysyms named otherwise. */
const LABELS: ReadonlyMap<string, string> = new Map([
  ["ampersand", "&"],
  ["apostrophe", "'"],
  ["asciicircum", "^"],
  ["asciitilde", "~"],
  ["asterisk", "*"],
  ["at", "@"],
  ["backslash", "\\"],
  ["BackSpace", "Backspace"],
  ["bar", "|"],
  ["braceleft", "{"],
  ["braceright", "}"],
  ["bracketleft", "["],
  ["bracketright", "]"],
  ["colon", ":"],
  ["comma", ","],
  ["dollar", "$"],
  ["equal", "="],
  ["exclam", "!"],
  ["grave", "`"],
  ["greater", ">"],
  ["less", "<"],
  ["minus", "Minus"],
  ["numbersign", "#"],
  ["Page_Down", "Page Down"],
  ["Page_Up", "Page Up"],
  ["parenleft", "("],
  ["parenright", ")"],
  ["percent", "%"],
  ["period", "."],
  ["plus", "Plus"],
  ["Print", "Print Screen"],
  ["question", "?"],
  ["quotedbl", '"'],
  ["Return", "Enter"],
  ["semicolon", ";"],
  ["slash", "/"],
  ["space", "Space"],
  ["underscore", "_"],
  ["XF86AudioLowerVolume", "Volume down"],
  ["XF86AudioMicMute", "Microphone mute"],
  ["XF86AudioMute", "Volume mute"],
  ["XF86AudioNext", "Next track"],
  ["XF86AudioPlay", "Play"],
  ["XF86AudioPrev", "Previous track"],
  ["XF86AudioRaiseVolume", "Volume up"],
  ["XF86AudioStop", "Stop"],
  ["XF86MonBrightnessDown", "Brightness down"],
  ["XF86MonBrightnessUp", "Brightness up"],
]);

const shownKey = (keysym: string): string =>
  /^[a-z]$/.test(keysym)
    ? keysym.toUpperCase()
    : (LABELS.get(keysym) ?? keysym);

/** Finger counts in words, by the counts touchpads usually tell apart. */
const COUNTS: ReadonlyMap<number, string> = new Map([
  [3, "Three"],
  [4, "Four"],
  [5, "Five"],
]);

const shownGesture = (written: string): string => {
  const { directions, edge, fingers, kind } = parseGesture(written);
  if (kind === "edge") {
    return `Swipe in from ${edge === undefined ? "any" : `the ${edge}`} edge`;
  } else {
    const turned = [...directions].some((way) => way.endsWith("clockwise"));
    const verb = turned ? "turn" : kind;
    const went = [...directions].map(shownDirection).join(" and ");
    const moved = went === "" ? verb : `${verb} ${went}`;
    return fingers === undefined
      ? `${moved.charAt(0).toUpperCase()}${moved.slice(1)} with three or more fingers`
      : `${COUNTS.get(fingers) ?? String(fingers)}-finger ${moved}`;
  }
};

const shownDirection = (direction: GestureDirection): string => {
  switch (direction) {
    case "inward":
      return "in";
    case "outward":
      return "out";
    case "clockwise":
    case "counterclockwise":
    case "down":
    case "left":
    case "right":
    case "up":
      return direction;
  }
};
