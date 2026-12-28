import { z } from "zod";

import { plainText } from "./plain-text";
import { shellNameSchema, shortened } from "./shell-name";

/** The longest note the card fits, in characters. */
const NOTE_FITS = 160;

/** A shell the user is trying, as the browser says it. */
export type Trial = z.infer<typeof trialSchema>;

/** What the browser calls `askAboutTrial` with. */
export const trialSchema = z.strictObject({
  /** The shell the user goes back to. */
  backTo: shellNameSchema,
  /** What was changed in the shell, or null while nothing takes changes. */
  changes: z.nullable(
    z.strictObject({
      /** Whether a change is being made. */
      changing: z.boolean(),
      /** How many changes Undo can take back. */
      made: z.int().nonnegative(),
      /** What to say of the last thing asked for, when it made no change. */
      note: z.nullable(
        z.string().transform((note) => shortened(plainText(note), NOTE_FITS)),
      ),
    }),
  ),
  trying: shellNameSchema,
});
