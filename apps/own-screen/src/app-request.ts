import type { FileChooserBody } from "@domicile-desktop/sdk/portal";
import { FileChooserMode } from "@domicile-desktop/sdk/portal";
import { z } from "zod";

import {
  agentReachSchema,
  agentWindowSchema,
  castPickSchema,
} from "./own-screen-wire-schemas";
import { plainText } from "./plain-text";

/** What an application wants, as the browser says it. */
export type AppRequest = z.infer<typeof appRequestSchema>;

/** The request of kind `Kind`. */
export type OfKind<Kind extends AppRequest["request"]["kind"]> = Extract<
  AppRequest["request"],
  { kind: Kind }
>;

/** Something an application may record. */
export type Offer = z.infer<typeof offerSchema>;

export type AgentWindow = z.infer<typeof agentWindowSchema>;

/** The user's answer to an application, as the compositor reads it. */
export type AppAnswer =
  | { kind: "access" }
  | {
      kind: "agent";
      reach:
        | { type: "desk" }
        | { type: "windows"; windows: readonly AgentWindow[] };
      remember: boolean;
    }
  | { kind: "canceled" }
  | {
      kind: "file_chooser";
      choices: Readonly<Record<string, string>>;
      current_filter?: number | undefined;
      paths: readonly string[];
    }
  | { kind: "input_capture" }
  | { kind: "screen_cast"; sources: readonly Offer["pick"][] }
  | { kind: "remote_desktop"; clipboard: boolean; devices: Devices };

export type Devices = z.infer<typeof devicesSchema>;

const text = z.string().transform(plainText);

const unlessEmpty = (value: string | null | undefined) =>
  value === "" || value === null ? undefined : value;

const optionalText = text.nullish().transform(unlessEmpty);

/**
 * A GTK label: `_` marks the next letter as the access key, and `__` is a
 * literal `_`. The SDK drops the marks from a shell's requests the same way.
 */
const label = text.transform((marked) => marked.replaceAll(/_(.)/gsu, "$1"));

const optional = <Schema extends z.ZodType>(schema: Schema) =>
  schema.nullish().transform((value) => value ?? undefined);

const devicesSchema = z.object({
  keyboard: z.boolean(),
  pointer: z.boolean(),
  touchscreen: z.boolean(),
});

const shownWindow = (window: AgentWindow): AgentWindow => ({
  ...window,
  title: plainText(window.title),
});

const shownWindowsSchema = z
  .array(agentWindowSchema)
  .transform((windows) => windows.map(shownWindow));

const shownReachSchema = agentReachSchema.transform((reach) =>
  reach.type === "windows"
    ? { ...reach, windows: reach.windows.map(shownWindow) }
    : reach,
);

/** A region is drawn on the desktop, so none is offered here. */
const offeredPickSchema = castPickSchema.transform((pick, context) => {
  if (pick.type === "region") {
    context.addIssue("a region is offered");
    return z.NEVER;
  } else {
    return pick;
  }
});

const offerSchema = z.object({
  app: optionalText,
  pick: offeredPickSchema,
  // A `data:` URL.
  picture: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  title: text,
});

/** An application's file dialog, as `useFileChooser` takes it. */
const fileChooserSchema = z
  .object({
    accept_label: label.nullish().transform(unlessEmpty),
    choices: z.array(
      z.object({
        id: z.string(),
        initial: z.string(),
        label,
        options: z.array(z.object({ id: z.string(), label })),
      }),
    ),
    current_filter: optional(z.int()),
    current_folder: optional(z.string()),
    current_name: optional(z.string()),
    directory: z.boolean(),
    files: z.array(z.string()),
    filters: z.array(z.object({ extensions: z.array(z.string()), name: text })),
    home: z.string(),
    mode: z.enum(["open", "save", "save_files"]),
    multiple: z.boolean(),
    title: text,
  })
  .transform(
    ({
      accept_label,
      current_filter,
      current_folder,
      current_name,
      mode,
      ...body
    }): FileChooserBody => ({
      ...body,
      acceptLabel: accept_label,
      currentFilter: current_filter,
      currentFolder: current_folder,
      currentName: current_name,
      mode: modeNamed(mode),
    }),
  );

const modeNamed = (mode: "open" | "save" | "save_files"): FileChooserMode => {
  switch (mode) {
    case "open":
      return FileChooserMode.Open;
    case "save":
      return FileChooserMode.Save;
    case "save_files":
      return FileChooserMode.SaveFiles;
  }
};

const base = { app_id: z.string().default(""), id: z.int() };

/**
 * What the browser calls `askForApp` with: the compositor's `ask_for_app` line.
 * A kind this page has no dialog for is refused: the user can't be asked it.
 */
export const appRequestSchema = z.object({
  apps: z
    .record(z.string(), text)
    .default({})
    .transform((names) => new Map(Object.entries(names))),
  asker: optionalText.transform((name) => name ?? "an app"),
  for_a_shell: z.boolean().default(false),
  offers: z.array(offerSchema).default([]),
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
      body: z.object({
        agent: text,
        current: optional(shownReachSchema),
        remembered: z.boolean().default(false),
        windows: shownWindowsSchema,
      }),
      kind: z.literal("agent"),
    }),
    z.object({
      ...base,
      body: fileChooserSchema,
      kind: z.literal("file_chooser"),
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
      body: z.object({ multiple: z.boolean() }),
      kind: z.literal("screen_cast"),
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
