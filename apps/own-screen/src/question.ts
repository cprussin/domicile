import type { Permission } from "@domicile-desktop/sdk/permission";
import { SHELL_PERMISSION_WORDS } from "@domicile-desktop/sdk-component-library/shell-permission-words";
import { z } from "zod";

import { plainText } from "./plain-text";
import { shellNameSchema } from "./shell-name";

/** What a shell wants, as the browser says it. */
export type Question = z.infer<typeof questionSchema>;

const isPermission = (name: string): name is Permission =>
  Object.hasOwn(SHELL_PERMISSION_WORDS, name);

/**
 * What the browser calls `askAboutShell` with. A permission this page has no
 * words for is refused: the user can't be asked about it.
 */
export const questionSchema = z.strictObject({
  /** Whether the shell has not run before. */
  firstUse: z.boolean(),
  id: z.int(),
  name: shellNameSchema,
  permissions: z.array(
    z.strictObject({
      permission: z
        .string()
        .refine(isPermission, { error: "no permission this page can ask for" }),
      reason: z.string().transform(plainText).optional(),
    }),
  ),
  /** Where the shell comes from: a package's name and version, or a path. */
  shell: z.string().transform(plainText),
  /** Whether the desktop is starting, so the user has none to keep. */
  starting: z.boolean(),
});
