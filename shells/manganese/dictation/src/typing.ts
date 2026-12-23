// Puts what was said into the window with the keyboard: as an input method
// does where its editor takes text input, and with key presses elsewhere.

import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";
import { eachOf } from "@domicile-desktop/sdk/streams";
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
   * Types `said` at the cursor. Rejects with why when it was not typed.
   * `follows` says the last dictation went into this window too.
   */
  type: (said: string, follows: boolean) => Promise<void>;
  /** Leaves the editor to other input methods. */
  end: () => void;
};

/**
 * Joins the desk as its input method, to hear of the editor before there is
 * text for it. `modifiersUp` settles once no modifier is held.
 */
export const startTyping = (
  domicile: TypingDesktop,
  modifiersUp: () => Promise<void>,
): Typing => {
  const heard: { field: KeyboardField | undefined } = { field: undefined };
  // Another input method, such as fcitx5, may be the desk's already. Key
  // presses reach the window then.
  const joined = domicile.keyboard.screen().then((result) =>
    result.match({
      Err: () => undefined,
      Ok: (listening) => {
        eachOf(listening.items, (field) => {
          heard.field = field;
        }).catch(logBroken);
        return listening;
      },
    }),
  );
  /** Whether an editor takes the text, where key presses would do otherwise. */
  const editor = (): KeyboardField | undefined =>
    heard.field?.enabled === true ? heard.field : undefined;
  return {
    end: () => {
      joined.then((listening) => listening?.stop()).catch(logBroken);
    },
    // A held modifier would make each key a chord.
    ready: () => (editor() === undefined ? modifiersUp() : Promise.resolve()),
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
        const typed = await domicile.keyboard.typeOnScreen({
          commit: spaced(said, field.surrounding, follows && !secret(field)),
        });
        typed.match({ Err: refused, Ok: () => undefined });
      }
    },
  };
};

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
