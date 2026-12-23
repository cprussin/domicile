import {
  WEBVIEW_FILE_CHOOSER_MODES,
  WEBVIEW_PERMISSIONS,
} from "@domicile-desktop/sdk/webview-element";
import { z } from "zod";

/** What a website asks for, as the browser sends it. */
export type SiteRequest = z.infer<typeof siteRequestSchema>;

/** The permissions a website asks to use. */
export type SitePermissions = z.infer<typeof permissionsSchema>;

/** What a website's file dialog needs. */
export type SiteFiles = z.infer<typeof filesSchema>;

const permissionSchema = z.enum(WEBVIEW_PERMISSIONS);
const permissionsSchema = z.tuple([permissionSchema], permissionSchema);

const filesSchema = z.object({
  /** Extensions, lowercase and without the dot; empty accepts any. */
  accept: z.array(z.string()),
  /** The absolute folder to start in; `""` for the home. */
  folder: z.string(),
  home: z.string(),
  mode: z.enum(WEBVIEW_FILE_CHOOSER_MODES),
  /** `""` for none. */
  suggestedName: z.string(),
});

/** `""` for a page that has none, such as one a website wrote itself. */
const originSchema = z.union([z.literal(""), z.url()]);

export const siteRequestSchema = z.union([
  z
    .object({
      id: z.number(),
      origin: originSchema,
      permissions: permissionsSchema,
    })
    .transform((asked) => ({ kind: "permissions" as const, ...asked })),
  z
    .object({ files: filesSchema, id: z.number(), origin: originSchema })
    .transform((asked) => ({ kind: "files" as const, ...asked })),
]);
