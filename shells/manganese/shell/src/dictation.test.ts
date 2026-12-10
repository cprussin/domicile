import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { KeyAction } from "@domicile-desktop/sdk/key-action";

import type { DictationDestination } from "./dictation";
import {
  createDictation,
  DictationEnd,
  DictationPhase,
  dictationKeybindings,
  insertTextArgv,
} from "./dictation";

/** The browser window with the keyboard when each test starts. */
const EDITOR: DictationDestination = { view: undefined, window: "7" };

/**
 * A desk whose recognizer hears `said`, or refuses to start when `refused`.
 * A test moves the keyboard with `keyboard.at`; the desk records what the
 * recognizer was asked, what went into a window, and each phase.
 */
const desk = (said: string, refused = false) => {
  const heard: string[] = [];
  const inserted: [DictationDestination, string][] = [];
  const phases: DictationPhase[] = [];
  const keyboard: { at: DictationDestination | undefined } = { at: EDITOR };
  const dictation = createDictation<string>({
    focused: () => keyboard.at,
    insert: (destination, text) => {
      inserted.push([destination, text]);
      return Promise.resolve(Ok<void, string>(undefined));
    },
    onPhase: (phase) => {
      phases.push(phase);
    },
    recognizer: {
      cancel: (): Promise<Result<void, string>> => {
        heard.push("cancel");
        return Promise.resolve(Ok<void, string>(undefined));
      },
      start: (): Promise<Result<void, string>> => {
        heard.push("start");
        return Promise.resolve(
          refused ? Err<void, string>("refused") : Ok<void, string>(undefined),
        );
      },
      stop: (): Promise<Result<string, string>> => {
        heard.push("stop");
        return Promise.resolve(Ok<string, string>(said));
      },
    },
  });
  return { dictation, heard, inserted, keyboard, phases };
};

describe("dictationKeybindings", () => {
  it("starts dictation on the chord's press and stops it on its release", () => {
    expect(dictationKeybindings("Meta+d")).toEqual({
      keybindings: {
        "Meta+d": KeyAction.Hold(
          KeyAction.SendShell(["dictation", "start"]),
          KeyAction.SendShell(["dictation", "stop"]),
        ),
      },
    });
  });

  it("refuses a chord that holds no Ctrl, Alt or Meta", () => {
    expect(() => dictationKeybindings("F9")).toThrow();
    expect(() => dictationKeybindings("Shift+F9")).toThrow();
    expect(() => dictationKeybindings("Super")).toThrow();
  });
});

describe("insertTextArgv", () => {
  it("sends the text to the window's page", () => {
    expect(insertTextArgv(EDITOR, "hi")).toEqual([
      "domicile",
      "devtools",
      "--window",
      "7",
      "Input.insertText",
      '{"text":"hi"}',
    ]);
  });

  it("sends the text to one view, quoted as JSON", () => {
    expect(
      insertTextArgv({ view: "3", window: "7" }, 'say "hi"\nthen go'),
    ).toEqual([
      "domicile",
      "devtools",
      "--window",
      "7",
      "--view",
      "3",
      "Input.insertText",
      '{"text":"say \\"hi\\"\\nthen go"}',
    ]);
  });
});

describe("createDictation", () => {
  it("inserts what was said into the window that had the keyboard at the press", async () => {
    const { dictation, inserted, phases } = desk("hello there");
    await dictation.press();

    expect(await dictation.release()).toEqual(
      Ok(DictationEnd.Inserted("hello there")),
    );
    expect(inserted).toEqual([[EDITOR, "hello there"]]);
    expect(phases).toEqual([
      DictationPhase.Listening,
      DictationPhase.Transcribing,
      DictationPhase.Idle,
    ]);
  });

  it("keeps the text and inserts nothing when the keyboard left the destination", async () => {
    const moves: (DictationDestination | undefined)[] = [
      { view: undefined, window: "8" },
      { view: "3", window: "7" },
      undefined,
    ];
    await Promise.all(
      moves.map(async (moved) => {
        const { dictation, inserted, keyboard } = desk("hello");
        await dictation.press();
        keyboard.at = moved;

        expect(await dictation.release()).toEqual(
          Ok(DictationEnd.Kept("hello")),
        );
        expect(inserted).toEqual([]);
      }),
    );
  });

  it("drops what was said when canceled before the release", async () => {
    const { dictation, heard, inserted } = desk("hello");
    await dictation.press();

    expect(await dictation.cancel()).toEqual(Ok(undefined));
    expect(await dictation.release()).toEqual(Ok(DictationEnd.Nothing()));
    expect(heard).toEqual(["start", "cancel"]);
    expect(inserted).toEqual([]);
  });

  it("starts the recognizer once for a press while listening", async () => {
    const { dictation, heard } = desk("hello");
    await dictation.press();

    expect(await dictation.press()).toEqual(Ok(false));
    expect(heard).toEqual(["start"]);
  });

  it("starts nothing when no browser window has the keyboard", async () => {
    const { dictation, heard, keyboard } = desk("hello");
    keyboard.at = undefined;

    expect(await dictation.press()).toEqual(Ok(false));
    expect(heard).toEqual([]);
  });

  it("goes back to idle when the recognizer refuses to start", async () => {
    const { dictation, heard, phases } = desk("hello", true);

    expect(await dictation.press()).toEqual(Err("refused"));
    expect(phases).toEqual([DictationPhase.Listening, DictationPhase.Idle]);
    expect(await dictation.release()).toEqual(Ok(DictationEnd.Nothing()));
    expect(heard).toEqual(["start"]);
  });

  it("inserts nothing when nothing was said", async () => {
    const { dictation, inserted } = desk(" \n ");
    await dictation.press();

    expect(await dictation.release()).toEqual(Ok(DictationEnd.Nothing()));
    expect(inserted).toEqual([]);
  });
});
