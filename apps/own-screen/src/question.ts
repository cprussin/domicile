import type { Permission } from "@domicile-desktop/sdk/permission";
import {
  SHELL_PERMISSION_WORDS,
  shellPermissionNamed,
} from "@domicile-desktop/sdk-component-library/shell-permission-words";
import { z } from "zod";

import { plainText } from "./plain-text";
import { shellNameSchema } from "./shell-name";

/** What a shell wants, as the browser says it. */
export type Question = z.infer<typeof questionSchema>;

/** Who published a shell, as Domicile checked. */
export type Publisher = z.infer<typeof publisherSchema>;

const isPermission = (name: string): name is Permission =>
  Object.hasOwn(SHELL_PERMISSION_WORDS, name);

const NO_WORDS = "no permission this page can ask for";

const permissionSchema = z.string().refine(isPermission, { error: NO_WORDS });

const publisherSchema = z.strictObject({
  /** The project its package was built from. Absent when nobody can tell. */
  repository: z
    .string()
    .transform((url) => plainText(url).replace(/^https:\/\//, ""))
    .optional(),
});

/**
 * What the browser calls `askAboutShell` with. A permission this page has no
 * words for is refused: the user can't be asked about it.
 */
export const questionSchema = z.strictObject({
  /** What the shell may do by running at all, before its first use. */
  everyday: z.array(permissionSchema),
  /** Whether the shell has not run before. */
  firstUse: z.boolean(),
  id: z.int(),
  name: shellNameSchema,
  permissions: z.array(
    z
      .strictObject({
        /** With its website after it, where it is for one. */
        permission: z.string(),
        reason: z.string().transform(plainText).optional(),
      })
      .transform(({ permission: name, reason }, context) => {
        const named = shellPermissionNamed(name);
        if (named === undefined) {
          context.addIssue(NO_WORDS);
          return z.NEVER;
        } else {
          return { ...named, reason };
        }
      }),
  ),
  /** Absent for a shell that is no package from npm. */
  publisher: publisherSchema.optional(),
  /** Where the shell comes from: a package's name and version, or a path. */
  shell: z.string().transform(plainText),
  /** Whether the desktop is starting, so the user has none to keep. */
  starting: z.boolean(),
  /** Why the running shell was taken out of the gallery, if this says so. */
  takenDown: z.string().transform(plainText).optional(),
});
