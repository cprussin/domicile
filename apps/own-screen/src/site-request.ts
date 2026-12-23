import { WEBVIEW_PERMISSIONS } from "@domicile-desktop/sdk/webview-element";
import { z } from "zod";

/** What a website asks for, as the browser sends it. */
export type SiteRequest = z.infer<typeof siteRequestSchema>;

const permissionSchema = z.enum(WEBVIEW_PERMISSIONS);

export const siteRequestSchema = z.object({
  id: z.number(),
  origin: z.url(),
  permissions: z.tuple([permissionSchema], permissionSchema),
});
