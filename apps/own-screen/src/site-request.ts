import {
  WEBVIEW_FILE_CHOOSER_MODES,
  WEBVIEW_IDENTITY_FIELDS,
  WEBVIEW_IDENTITY_PURPOSES,
  WEBVIEW_PERMISSIONS,
  WEBVIEW_PROMPT_KINDS,
} from "@domicile-desktop/sdk/webview-element";
import { z } from "zod";

import { plainText } from "./plain-text";

/** What a website asks for, as the browser sends it. */
export type SiteRequest = z.infer<typeof siteRequestSchema>;

/** The permissions a website asks to use. */
export type SitePermissions = z.infer<typeof permissionsSchema>;

/** What a website's file dialog needs. */
export type SiteFiles = z.infer<typeof filesSchema>;

/** Which device a website may use. */
export type SiteDevice = z.infer<typeof deviceSchema>;

/** A step of signing in to a website with an account. */
export type SiteIdentity = z.infer<typeof identitySchema>;

/** A link a website opens in an application. */
export type SiteLink = z.infer<typeof linkSchema>;

/** A server that asks for a name and password. */
export type SiteSignIn = z.infer<typeof signInSchema>;

/** What the browser asks for a website, in place of a dialog of its own. */
export type SitePrompt = z.infer<typeof promptSchema>;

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
  /**
   * The kinds of file to switch between, in place of `accept`; empty for no
   * choice. Absent from an engine without it.
   */
  types: z
    .array(
      z.object({
        extensions: z.array(z.string()),
        name: z.string().transform(plainText),
      }),
    )
    .optional(),
});

const deviceSchema = z.object({
  /** Absent until the browser has looked. Sent again as they come and go. */
  devices: z
    .array(
      z.object({
        id: z.number(),
        name: z.string().transform(plainText),
      }),
    )
    .optional(),
  /** Chrome's question, naming the site and the kind of device. */
  title: z.string().transform(plainText),
});

const plainSchema = z.string().transform(plainText);

const identityProviderSchema = z.object({
  /** Whether it can sign in another account. */
  addAccount: z.boolean(),
  /** Such as `google.com`. */
  name: plainSchema,
});

const identityStep = {
  /** The part of the page that asks, when it is another site's. */
  frameSite: plainSchema,
  /** Never empty: accounts name theirs by index. */
  providers: z.tuple([identityProviderSchema], identityProviderSchema),
  purpose: z.enum(WEBVIEW_IDENTITY_PURPOSES),
  /** The site to sign in to, as the browser names it. */
  site: plainSchema,
};

/** The other steps ask nothing. */
const identitySchema = z.discriminatedUnion("step", [
  z.object({
    ...identityStep,
    accounts: z.array(
      z.object({
        /** Its email address, most often. */
        identifier: plainSchema,
        name: plainSchema,
        // A `data:` URL.
        picture: z.string(),
        provider: z.number(),
        /** What signing in with it for the first time shares. */
        shared: z.array(z.enum(WEBVIEW_IDENTITY_FIELDS)),
      }),
    ),
    step: z.literal("accounts"),
  }),
  z.object({ ...identityStep, step: z.literal("signed-out") }),
  z.object({
    ...identityStep,
    /** Whether the provider has a page about it. */
    hasDetails: z.boolean(),
    step: z.literal("error"),
  }),
]);

const linkSchema = z.object({
  /** Whether such links may open unasked from then on. */
  mayRemember: z.boolean(),
  /** Such as `zoommtg://zoom.us/join?confno=1`. */
  url: z.url(),
});

const signInSchema = z.object({
  /** Whether a proxy asks, and not a website. */
  proxy: z.boolean(),
  /** `false` when others on the network could read the password. */
  secure: z.boolean(),
});

const promptSchema = z.object({
  details: z.array(
    // A certificate is its name and its issuer, a line each.
    z.string().transform((detail) =>
      detail
        .split("\n")
        .map((line) => plainText(line))
        .join("\n"),
    ),
  ),
  /** The rest hand nothing over, so the shell asks them. */
  kind: z
    .enum(WEBVIEW_PROMPT_KINDS)
    .exclude(["file-restricted", "resend-form", "unresponsive"]),
  pin: z.string().transform(plainText),
  subject: z.string().transform(plainText),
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
    .object({ device: deviceSchema, id: z.number(), origin: originSchema })
    .transform((asked) => ({ kind: "device" as const, ...asked })),
  z
    .object({ files: filesSchema, id: z.number(), origin: originSchema })
    .transform((asked) => ({ kind: "files" as const, ...asked })),
  z
    .object({ id: z.number(), identity: identitySchema, origin: originSchema })
    .transform((asked) => ({ kind: "identity" as const, ...asked })),
  z
    .object({ id: z.number(), link: linkSchema, origin: originSchema })
    .transform((asked) => ({ kind: "link" as const, ...asked })),
  z
    .object({ id: z.number(), origin: originSchema, prompt: promptSchema })
    .transform((asked) => ({ kind: "prompt" as const, ...asked })),
  z
    .object({ id: z.number(), origin: originSchema, signIn: signInSchema })
    .transform((asked) => ({ kind: "sign-in" as const, ...asked })),
]);
