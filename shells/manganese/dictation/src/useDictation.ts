import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Dictation } from "./create-dictation";
import { createDictation } from "./create-dictation";
import type { Tidier } from "./create-tidier";
import { asSaid, createTidier } from "./create-tidier";
import { downloadModel, recordSpeech, tidySpeech } from "./programs";
import { DictationStateKind } from "./state";
import { startTyping } from "./typing";
import { waits } from "./waits";

const log = logger("dictation");

type Options = {
  /** Whether "um"s and false starts are left out, and punctuation fixed. */
  cleansUp: boolean;
  /** Whether the desk is locked, which ends a dictation. */
  locked: boolean;
  /** Whether any modifier is down. */
  modifierHeld: boolean;
  /** The argv a press records through; `domicile-transcribe` while empty. */
  program: readonly string[];
  /** Whether words show as they are said, before they are typed. */
  showsWords: boolean;
};

/** What each dictation reads anew, so a change takes effect at the next one. */
type Choices = Pick<Options, "cleansUp" | "program" | "showsWords">;

/**
 * The desk's dictation. While one is under way, Escape cancels it, whichever
 * window has the keyboard.
 */
export const useDictation = (
  domicile: Domicile,
  { cleansUp, locked, modifierHeld, program, showsWords }: Options,
): Dictation => {
  const latest = useRef<Choices>({ cleansUp, program, showsWords });
  const [{ dictation, modifiers }] = useState(() =>
    dictationOn(domicile, latest),
  );

  useLayoutEffect(() => {
    modifiers.set(!modifierHeld);
  }, [modifiers, modifierHeld]);

  useLayoutEffect(() => {
    latest.current = { cleansUp, program, showsWords };
  }, [cleansUp, program, showsWords]);

  useEffect(() => {
    if (locked) {
      dictation.cancel();
    }
  }, [dictation, locked]);

  useEffect(() => cancelOnEscape(domicile, dictation), [dictation, domicile]);

  return dictation;
};

/**
 * Tells `dictation` which window has the keyboard; `undefined` while none or a
 * panel has it.
 */
export const useDictationFocus = (
  dictation: Dictation,
  focused: string | undefined,
): void => {
  // Before the paint, so a press right after a focus finds the new window.
  useLayoutEffect(() => {
    dictation.focus(focused);
  }, [dictation, focused]);
};

const dictationOn = (
  domicile: Domicile,
  latest: { readonly current: Choices },
) => {
  const modifiers = waits();
  const report = (why: unknown) => {
    log.error("failed", why);
  };
  return {
    dictation: createDictation({
      download: (onProgress) =>
        downloadModel(domicile, latest.current.cleansUp, onProgress),
      now: Date.now,
      record: (onSpeech) =>
        recordSpeech(domicile, latest.current.program, onSpeech),
      report,
      showsWords: () => latest.current.showsWords,
      // The user's own program may write another language, which the model
      // that tidies does not know.
      startTidying: (onChange) =>
        latest.current.cleansUp && latest.current.program.length === 0
          ? startTidying(domicile, onChange, report)
          : asSaid,
      startTyping: () => startTyping(domicile, modifiers.until),
    }),
    modifiers,
  };
};

const startTidying = (
  domicile: Domicile,
  onChange: () => void,
  report: (why: unknown) => void,
): Tidier =>
  createTidier({
    onChange,
    patience: () =>
      new Promise((resolve) => {
        setTimeout(resolve, TIDIES_FOR_MS);
      }),
    report,
    start: (onTidied) => tidySpeech(domicile, onTidied),
  });

/** How long words wait to be tidied once the microphone is off. */
const TIDIES_FOR_MS = 5000;

/**
 * Escape alone, and with Meta still held for the default chord. Grabbed only
 * while a dictation is under way, so it stays the windows' own otherwise.
 */
const CANCELS = ["Escape", "Meta+Escape"] as const;

const cancelOnEscape = (
  { keyboard }: Pick<Domicile, "keyboard">,
  dictation: Dictation,
): (() => void) => {
  const grabbed = { now: false };
  const follow = () => {
    const { kind } = dictation.state();
    const wanted =
      kind === DictationStateKind.Listening ||
      kind === DictationStateKind.Writing;
    if (wanted !== grabbed.now) {
      grabbed.now = wanted;
      for (const chord of CANCELS) {
        if (wanted) {
          keyboard.grab(chord);
        } else {
          keyboard.ungrab(chord);
        }
      }
    }
  };
  const stopFollowing = dictation.subscribe(follow);
  const stopHearing = keyboard.on("shortcut", ({ chord }) => {
    if (grabbed.now && CANCELS.some((cancels) => cancels === chord)) {
      dictation.cancel();
    }
  });
  return () => {
    dictation.cancel();
    stopFollowing();
    stopHearing();
  };
};
