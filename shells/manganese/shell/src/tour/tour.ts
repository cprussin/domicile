// The tour's lessons, and what on the desk shows that each was done.

import {
  focus,
  launcher,
  overview,
  split,
  workspace,
} from "@domicile-desktop/manganese-window-management/keyboard/commands";
import { isGesture } from "@domicile-desktop/sdk/gesture-binding";
import type { KeyAction } from "@domicile-desktop/sdk/key-action";
import { KeyActionKind } from "@domicile-desktop/sdk/key-action";
import type { ShellKeybindings } from "@domicile-desktop/sdk/own-keybindings";
import { ownKeybindings } from "@domicile-desktop/sdk/own-keybindings";

/** What of the desk the tour watches. */
export type Sight = {
  /** The focused window. */
  active: string | undefined;
  overviewOpen: boolean;
  /** How many of the shell's keys were pressed so far. */
  pressed: number;
  /** How many windows the focused screen shows at once. */
  sideBySide: number;
  /** Every open window. */
  windows: readonly string[];
  /** The workspace the focused screen shows, or `undefined` with no screen. */
  workspace: string | undefined;
};

/** One thing to do. */
export type Lesson = {
  title: string;
  body: string;
  /** What to press together, as the keys' names. */
  keys: readonly string[];
  /** Whether `now` shows it was done `since` the lesson began. */
  done: (since: Sight, now: Sight) => boolean;
};

/** The lesson someone is on, past the last once every one is done. */
export type Tour = {
  lesson: number;
  /** The desk as the lesson began. */
  since: Sight;
};

/** The tour from its start, on a desk that looks like `sight`. */
export const startedOn = (sight: Sight): Tour => ({ lesson: 0, since: sight });

/** `tour` on its next lesson. */
export const next = ({ lesson }: Tour, sight: Sight): Tour => ({
  lesson: lesson + 1,
  since: sight,
});

/**
 * `tour` once the desk looks like `sight`: past each lesson that shows is
 * done, or the same object when none is.
 */
export const followed = (
  tour: Tour,
  lessons: readonly Lesson[],
  sight: Sight,
): Tour => {
  const lesson = lessons[tour.lesson];
  if (lesson === undefined) {
    return tour;
  } else if (lesson.done(tour.since, sight)) {
    return followed(next(tour, sight), lessons, sight);
  } else if (sight.overviewOpen && !tour.since.overviewOpen) {
    // The overview's lesson ends as it closes again.
    return { ...tour, since: { ...tour.since, overviewOpen: true } };
  } else {
    return tour;
  }
};

/** The lessons for a shell with `keybindings`: those it binds a key to. */
export const lessonsFor = (keybindings: ShellKeybindings): readonly Lesson[] =>
  LESSONS.flatMap(({ command, usually, ...lesson }) => {
    const keys = keysFor(keybindings, command, usually);
    return keys === undefined ? [] : [{ ...lesson, keys }];
  });

/** The keys that open the launcher, or `undefined` when none do. */
export const launcherKeys = (
  keybindings: ShellKeybindings,
): readonly string[] | undefined =>
  keysFor(keybindings, launcher(), LAUNCHER_CHORD);

const LAUNCHER_CHORD = "Meta+space";

const opened = (since: Sight, now: Sight): boolean =>
  now.windows.some((id) => !since.windows.includes(id));

type Taught = Omit<Lesson, "keys"> & {
  /** What its keys run. */
  command: KeyAction;
  /** The chord to teach, of the several that run it. */
  usually: string;
};

const LESSONS: readonly Taught[] = [
  {
    body: "The Super key, the one with the Windows logo, drives everything here. Press these, then pick any app or type a website.",
    command: launcher(),
    done: opened,
    title: "Open anything",
    usually: LAUNCHER_CHORD,
  },
  {
    body: "Same keys. Apps, files, websites and searches all start here.",
    command: launcher(),
    done: opened,
    title: "Now open a second one",
    usually: LAUNCHER_CHORD,
  },
  {
    body: "New windows open as tabs. This moves one out to the right.",
    command: split("h"),
    done: (_, now) => now.sideBySide > 1,
    title: "Put them side by side",
    usually: "Meta+b",
  },
  {
    body: "The keyboard goes where the bright edge is. The arrow keys move it.",
    command: focus("left"),
    // The pointer moves the focus too, so only with a key.
    done: (since, now) =>
      now.active !== since.active && now.pressed > since.pressed,
    title: "Hop between them",
    usually: "Meta+Left",
  },
  {
    body: "Each number is a workspace of its own. Your windows wait where you left them.",
    command: workspace("2"),
    done: (since, now) => now.workspace !== since.workspace,
    title: "Get a fresh desk",
    usually: "Meta+2",
  },
  {
    body: "Tap it to see every workspace, then click where you want to go.",
    command: overview(),
    done: (since, now) => since.overviewOpen && !now.overviewOpen,
    title: "See all of it",
    usually: "Meta",
  },
];

/** The keys of the chord that runs `command`, `usually` if it does. */
const keysFor = (
  keybindings: ShellKeybindings,
  command: KeyAction,
  usually: string,
): readonly string[] | undefined => {
  const chords = [...(ownKeybindings(keybindings).get("default") ?? [])]
    .filter(([chord, action]) => !isGesture(chord) && same(action, command))
    .map(([chord]) => chord);
  const chord = chords.includes(usually) ? usually : chords[0];
  return chord?.split("+").map(keyName);
};

const same = (one: KeyAction, other: KeyAction): boolean =>
  one.kind === KeyActionKind.SendShell &&
  other.kind === KeyActionKind.SendShell &&
  one.args.join(" ") === other.args.join(" ");

/** A chord's part as the key is called. */
const keyName = (part: string): string =>
  KEY_NAMES.get(part) ?? (part.length === 1 ? part.toUpperCase() : part);

const KEY_NAMES: ReadonlyMap<string, string> = new Map([
  ["Down", "Down arrow"],
  ["Left", "Left arrow"],
  ["Meta", "Super"],
  ["Right", "Right arrow"],
  ["space", "Space"],
  ["Up", "Up arrow"],
]);
