import { z } from "zod";

import { plainText } from "./plain-text";

/** What an application wants, as the browser says it. */
export type AppRequest = z.infer<typeof appRequestSchema>;

/** The user's answer to an application, as the compositor reads it. */
export type AppAnswer =
  | { kind: "access" }
  | { kind: "canceled" }
  | { kind: "input_capture" }
  | { kind: "remote_desktop"; clipboard: boolean; devices: Devices };

export type Devices = z.infer<typeof devicesSchema>;

const text = z.string().transform(plainText);

const optionalText = text
  .nullish()
  .transform((value) => (value === "" || value === null ? undefined : value));

const devicesSchema = z.object({
  keyboard: z.boolean(),
  pointer: z.boolean(),
  touchscreen: z.boolean(),
});

const base = { id: z.int() };

/**
 * What the browser calls `askForApp` with: the compositor's `ask_for_app` line.
 * A kind this page has no dialog for is refused: the user can't be asked it.
 */
export const appRequestSchema = z.object({
  asker: optionalText.transform((name) => name ?? "an app"),
  request: z.discriminatedUnion("kind", [
    z.object({
      ...base,
      body: z.object({
        body: optionalText,
        deny_label: optionalText,
        grant_label: optionalText,
        subtitle: optionalText,
        title: text,
      }),
      kind: z.literal("access"),
    }),
    z.object({
      ...base,
      body: z.object({ image: optionalText, name: text, reason: optionalText }),
      kind: z.literal("account"),
    }),
    z.object({
      ...base,
      body: z.object({ devices: devicesSchema }),
      kind: z.literal("input_capture"),
    }),
    z.object({
      ...base,
      body: z.object({ clipboard: z.boolean(), devices: devicesSchema }),
      kind: z.literal("remote_desktop"),
    }),
    z.object({
      ...base,
      body: z.object({
        devices: z.array(
          z.object({ product: optionalText, vendor: optionalText }),
        ),
      }),
      kind: z.literal("usb"),
    }),
    z.object({
      ...base,
      body: z.object({ set_on: z.enum(["background", "lockscreen", "both"]) }),
      kind: z.literal("wallpaper"),
    }),
  ]),
});
