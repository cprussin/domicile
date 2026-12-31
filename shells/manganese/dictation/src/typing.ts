// Puts what was said into the window with the keyboard: as an input method
// does where its editor takes text input, and with key presses elsewhere.

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type {
  KeyboardField,
  ScreenTyping,
} from "@domicile-desktop/sdk/screen-keyboard";
import { eachOf } from "@domicile-desktop/sdk/streams";
import { endOf } from "./end-of";
import { spaced } from "./spaced";

const log = logger("dictation");

type TypingDesktop = {
  keyboard: Pick<Domicile["keyboard"], "screen" | "typeOnScreen">;
  processes: Pick<Domicile["processes"], "run">;
};

/** The desk's input method for one dictation. */
export type Typing = {
  /** Settles once `type` can type: a held modifier can stand in its way. */
  ready: () => Promise<void>;
  /**
   * Shows `words` at the cursor, in place of the last ones shown, until `type`
   * or `end`. Settles with whether they need no other place to show: an editor
   * that takes only key presses shows none, and a secret shows nowhere.
   */
  show: (words: string, follows: boolean) => Promise<boolean>;
  /**
   * Whether the editor let go of the words shown, as when the user clicks
   * elsewhere. Some editors keep them there, so typing would say them twice.
   */
  moved: () => boolean;
  /**
   * Types `said` at the cursor. Rejects with why when it was not typed.
   * `follows` says the last dictation went into this window too.
   */
  type: (said: string, follows: boolean) => Promise<void>;
  /** Takes back the words shown, and leaves the editor to other input methods. */
  end: () => void;
};

/**
 * Joins the desk as its input method, to hear of the editor before there is
 * text for it. `modifiersUp` settles once no modifier is held, and `patience`
 * once an editor had long enough to take what it was sent.
 */
export const startTyping = (
  domicile: TypingDesktop,
  modifiersUp: () => Promise<void>,
  patience: () => Promise<void> = defaultPatience,
): Typing => {
  const heard: {
    field: KeyboardField | undefined;
    /** Called once the editor says something. */
    onField: () => void;
  } = { field: undefined, onField: () => undefined };
  // The field from before any words showed. An editor can count those in its
  // text, which would move the space they start with.
  const showing: { moved: boolean; over: KeyboardField | undefined } = {
    moved: false,
    over: undefined,
  };
  // Another input method, such as fcitx5, may be the desk's already. Key
  // presses reach the window then.
  const joined = domicile.keyboard.screen().then((result) =>
    result.match({
      Err: () => undefined,
      Ok: (listening) => {
        eachOf(listening.items, (field) => {
          heard.field = field;
          heard.onField();
          // An editor that lets go of the words leaves the input method, and
          // comes back to it after.
          if (!field.enabled && showing.over !== undefined) {
            showing.over = undefined;
            showing.moved = true;
          }
        }).catch(logBroken);
        return listening;
      },
    }),
  );
  // Some editors, such as foot, drop what crosses their answer to the last.
  const sending: { last: Promise<void> } = { last: Promise.resolve() };
  /** Sends `typed` once the editor took what was sent before it. */
  const send = async (typed: ScreenTyping) => {
    const { last } = sending;
    const taken = Promise.withResolvers<void>();
    sending.last = taken.promise;
    await last;
    heard.onField = taken.resolve;
    const sent = await domicile.keyboard.typeOnScreen(typed);
    patience().then(taken.resolve, logBroken);
    return sent;
  };
  /** Whether an editor takes the text, where key presses would do otherwise. */
  const editor = (): KeyboardField | undefined =>
    heard.field?.enabled === true ? heard.field : undefined;
  const at = (said: string, field: KeyboardField, follows: boolean) =>
    spaced(said, field.surrounding, follows && !secret(field));
  /** Takes back the words shown, if any. */
  const takeBack = async () => {
    if (showing.over !== undefined) {
      showing.over = undefined;
      const took = await send({});
      took.match({
        // The editor left, and the words with it.
        Err: ({ message }) => {
          log.debug("no words to take back", message);
        },
        Ok: () => undefined,
      });
    }
  };
  return {
    end: () => {
      takeBack()
        .then(() => joined)
        .then((listening) => listening?.stop())
        .catch(logBroken);
    },
    moved: () => showing.moved,
    // A held modifier would make each key a chord.
    ready: () => (editor() === undefined ? modifiersUp() : Promise.resolve()),
    show: async (words, follows) => {
      const field = editor();
      if (field !== undefined && secret(field)) {
        return true;
      } else if (field === undefined || showing.moved) {
        return false;
      } else {
        showing.over ??= field;
        const text = endOf(at(words, showing.over, follows), MOST_SHOWN);
        const end = new TextEncoder().encode(text).length;
        const shown = await send({
          preedit: { cursorBegin: end, cursorEnd: end, text },
        });
        return shown.match({ Err: refused, Ok: () => true });
      }
    },
    type: async (said, follows) => {
      const field = editor();
      if (field === undefined) {
        const ran = await domicile.processes.run([
          "domicile",
          "type",
          spaced(said, undefined, follows),
        ]);
        ran.match({
          Err: refused,
          Ok: ({ code, stderr }) => {
            if (code !== 0) {
              throw new Error(`domicile type: ${stderr.trim()}`);
            }
          },
        });
      } else {
        const commit = at(said, showing.over ?? field, follows);
        // It takes the place of the words shown.
        showing.over = undefined;
        const typed = await send({ commit });
        typed.match({ Err: refused, Ok: () => undefined });
      }
    },
  };
};

/** Long past a window's answer, and too short to notice. */
const PATIENCE_MS = 50;

const defaultPatience = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, PATIENCE_MS);
  });

/**
 * The most bytes of words that can still change. Wayland takes a message of 4096
 * bytes at most, and an editor gets them in one.
 */
const MOST_SHOWN = 4000;

/** Whether `field` says nothing of its text because it is a secret. */
const secret = ({ hints, purpose }: KeyboardField): boolean =>
  purpose === "password" ||
  purpose === "pin" ||
  hints.includes("hidden_text") ||
  hints.includes("sensitive_data");

const refused = ({ message }: { message: string }): never => {
  throw new Error(message);
};

const logBroken = (error: unknown): void => {
  log.warn("could not hear the editor, so it gets key presses", error);
};
