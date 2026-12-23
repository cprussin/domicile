import { z } from "zod";

import { shellNameSchema } from "./shell-name";

/** A shell the user is trying, as the browser says it. */
export type Trial = z.infer<typeof trialSchema>;

/** What the browser calls `askAboutTrial` with. */
export const trialSchema = z.strictObject({
  /** The shell the user goes back to. */
  backTo: shellNameSchema,
  trying: shellNameSchema,
});
