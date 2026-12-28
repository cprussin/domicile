// Generated from `platform/app-runtimes/host/wire/app-host.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/app-runtimes/host/src/lib.rs`, write its schema afresh (see
// `tests/app_host_schema.rs` there) and run `bun run generate` in
// `platform/sdk/core`.
//
// What `domicile-app-host` answers and tells an app, which the client
// parses. A parse drops keys it does not know, so a newer host can add
// fields.

import { z } from "zod";

/**
 * How a profile's pages block ads and trackers. See
 * [`Protections::block_ads_and_trackers`].
 */
export const adBlockingSchema = z.enum(["standard", "strict", "off"]);

/** Who draws a window. */
export const windowKindSchema = z.enum(["native", "browser"]);

/** A window an agent may be let reach. */
export const agentWindowSchema = z.object({
  app: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  id: z.string(),
  kind: windowKindSchema,
  title: z.string(),
});

/** What an agent may reach. */
export const agentReachSchema = z.union([
  z.object({
    type: z.literal("desk"),
  }),
  z.object({
    type: z.literal("windows"),
    windows: z.array(agentWindowSchema),
  }),
]);

/** A message the host sends unasked, without an `id`. */
export const appEventSchema = z.union([
  z.object({
    type: z.literal("changed"),
  }),
  z.object({
    done: z.number().int().min(0).max(4_294_967_295),
    total: z.number().int().min(0).max(4_294_967_295),
    type: z.literal("import_progress"),
  }),
]);

/** A shortcut an application holds. */
export const appKeySchema = z.object({
  app: z.string(),
  chord: z.string(),
  description: z.string(),
});

/** A file Settings edits. */
export const hostFileSchema = z.object({
  path: z.string(),
  text: z.string(),
  writable: z.boolean(),
});

/**
 * The keyboard the computer was set up with, as `localectl` shows it.
 *
 * The desktop types on it when the config sets no layout of its own.
 */
export const systemKeyboardSchema = z.object({
  xkb_layout: z.string(),
  xkb_model: z.string(),
  xkb_options: z.array(z.string()),
  xkb_variant: z.string(),
});

/**
 * What a site gets when it asks. Setting a permission's default removes the
 * site's own setting.
 */
export const settingSchema = z.enum(["ask", "allow", "block"]);

/** A permission a site can be granted. */
export const permissionSchema = z.enum([
  "camera",
  "microphone",
  "location",
  "notifications",
  "clipboard",
  "midi",
  "window-management",
  "local-fonts",
  "idle-detection",
  "automatic-downloads",
]);

/** One permission one site has a stored setting for. */
export const sitePermissionSchema = z.object({
  origin: z.string(),
  permission: permissionSchema,
  setting: settingSchema,
});

/** Every permission's default and every site's own setting. */
export const siteSettingsSchema = z.object({
  defaults: z.object({
    "automatic-downloads": settingSchema.optional(),
    camera: settingSchema.optional(),
    clipboard: settingSchema.optional(),
    "idle-detection": settingSchema.optional(),
    "local-fonts": settingSchema.optional(),
    location: settingSchema.optional(),
    microphone: settingSchema.optional(),
    midi: settingSchema.optional(),
    notifications: settingSchema.optional(),
    "window-management": settingSchema.optional(),
  }),
  sites: z.array(sitePermissionSchema),
});

/** A part of a site the user hid from a browser window. */
export const hiddenElementSchema = z.object({
  name: z.string(),
  selector: z.string(),
});

/**
 * One site with ad blocking, protections or hidden parts of its own in one
 * browser profile.
 */
export const sitePrivacySchema = z.object({
  block_ads_and_trackers: adBlockingSchema
    .nullish()
    .transform((value) => value ?? undefined),
  hidden: z.array(hiddenElementSchema),
  profile: z.string(),
  protections: z.object({
    block_popups: z.boolean().optional(),
    hide_cookie_banners: z.boolean().optional(),
    hide_device_details: z.boolean().optional(),
    remove_tracking_from_links: z.boolean().optional(),
  }),
  site: z.string(),
});

/** One camera or microphone. */
export const mediaDeviceSchema = z.object({
  id: z.string(),
  name: z.string(),
});

/**
 * Each kind's devices, most preferred first. A site that names no device gets
 * the first.
 */
export const mediaDevicesSchema = z.object({
  cameras: z.array(mediaDeviceSchema),
  microphones: z.array(mediaDeviceSchema),
});

/** An installed icon or cursor theme. */
export const installedThemeSchema = z.object({
  name: z.string(),
  title: z.string(),
});

/** Keys a command was given that something else holds. */
export const blockedKeysSchema = z.object({
  holder: z.string(),
  keys: z.string(),
});

/**
 * One of an extension's commands and its keys, which `settings.commands`
 * changes.
 */
export const extensionCommandSchema = z.object({
  blocked: blockedKeysSchema.nullish().transform((value) => value ?? undefined),
  description: z.string(),
  keys: z.string(),
  name: z.string(),
});

/** [`SiteAccess`] other than a list of sites. */
export const siteAccessModeSchema = z.enum(["on_click", "all_sites"]);

/**
 * Which sites an extension runs on: a mode, or only the hosts listed (each
 * also as `*.host` for its subdomains).
 */
export const siteAccessSchema = z.union([
  siteAccessModeSchema,
  z.array(z.string()),
]);

/**
 * One extension's chrome://extensions settings, in
 * [`HostMessage::Extensions`]. Each is left as the user set it when absent,
 * as is a command `commands` leaves out.
 */
export const extensionSettingsSchema = z.object({
  commands: z.record(z.string(), z.string()).optional(),
  file_access: z
    .boolean()
    .nullish()
    .transform((value) => value ?? undefined),
  site_access: siteAccessSchema
    .nullish()
    .transform((value) => value ?? undefined),
  user_scripts: z
    .boolean()
    .nullish()
    .transform((value) => value ?? undefined),
});

/**
 * An installed extension with its icon, which a page's sandbox cannot read
 * from its file.
 */
export const shownExtensionSchema = z.object({
  commands: z.array(extensionCommandSchema),
  description: z.string(),
  enabled: z.boolean(),
  icon: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  icon_path: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  id: z.string(),
  name: z.string(),
  options_url: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  settings: extensionSettingsSchema,
  version: z.string(),
});

/** One extension's switch in a profile. */
export const profileExtensionSchema = z.object({
  enabled: z.boolean(),
  id: z.string(),
  locked: z.boolean(),
});

/** One browser profile. */
export const listedBrowserProfileSchema = z.object({
  color: z.string(),
  extensions: z.array(profileExtensionSchema),
  id: z.string(),
  name: z.string(),
  private: z.boolean(),
});

/** A site that opens in a profile other than the default. */
export const listedBrowserSiteSchema = z.object({
  pinned: z.boolean(),
  profile: z.string(),
  site: z.string(),
});

/** Every browser profile, and where each listed site opens. */
export const browserProfileListSchema = z.object({
  default_private_profile: z.string(),
  default_profile: z.string(),
  profiles: z.array(listedBrowserProfileSchema),
  sites: z.array(listedBrowserSiteSchema),
});

/** One page in the history. */
export const historyItemSchema = z.object({
  favicon: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  title: z.string(),
  url: z.string(),
});

/** A profile whose history can be imported. */
export const importSourceSchema = z.object({
  account: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  from: z.string(),
  id: z.string(),
  last_import: z
    .number()
    .nullish()
    .transform((value) => value ?? undefined),
  profile: z.string(),
});

/** What one host stores: cookies, local storage, IndexedDB and the rest. */
export const siteDataSchema = z.object({
  bytes: z.number(),
  cookies: z.number().int().min(0).max(4_294_967_295),
  host: z.string(),
});

/** The kinds of reason a flag can't be changed. */
export const flagReasonSchema = z.enum([
  "platform",
  "missing_part",
  "protection",
  "unchecked",
  "command_line",
]);

/** Why a flag can't be changed. */
export const flagUnavailableSchema = z.object({
  detail: z.string(),
  reason: flagReasonSchema,
});

/** One of Chromium's flags. */
export const engineFlagSchema = z.object({
  chosen: z.number().int().min(0).max(4_294_967_295),
  description: z.string(),
  id: z.string(),
  name: z.string(),
  on: z
    .boolean()
    .nullish()
    .transform((value) => value ?? undefined),
  options: z.array(z.string()),
  running: z.number().int().min(0).max(4_294_967_295),
  running_text: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  text: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  unavailable: flagUnavailableSchema
    .nullish()
    .transform((value) => value ?? undefined),
});

/** Every flag the engine was built with. */
export const engineFlagsSchema = z.object({
  flags: z.array(engineFlagSchema),
  left_out: z.boolean(),
});

/**
 * One step from the top of the config down to a value: a key, or an index
 * into a list.
 */
export const configKeySchema = z.union([z.number().int().min(0), z.string()]);

/**
 * A temporary change to the config: `value`, JSON text, in place of what the
 * config file has at `path`, which is `written` (`null` where it has
 * nothing). See [`ChromeMessage::SetConfigOverride`].
 */
export const configOverrideSchema = z.object({
  path: z.array(configKeySchema),
  value: z.string(),
  written: z.string(),
});

/**
 * Whether a monitor is driven in HDR10: BT.2020 primaries with the PQ
 * transfer function. See `docs/COLOR.md`.
 */
export const displayHdrSchema = z.enum(["unsupported", "off", "on"]);

/**
 * A lit monitor as a display profile names it. See
 * [`HostMessage::Monitors`].
 */
export const monitorInfoSchema = z.object({
  hdr: displayHdrSchema,
  mode: z.array(z.number().int().min(0).max(4_294_967_295)).min(2).max(2),
  names: z.array(z.string()),
});

/** A key or gesture the shell binds. See `domicile_protocol::ShellBinding`. */
export const shellKeySchema = z.object({
  action: z.string(),
  chord: z.string(),
  description: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  mode: z.string(),
});

/** Answers `desk_keys`. */
export const deskKeysSchema = z.object({
  apps: z.array(appKeySchema),
  shell: z.array(shellKeySchema),
});

/**
 * Something a shell may do beyond drawing the desktop, as its package lists
 * it in `domicile.permissions`. See `docs/SHELL-PERMISSIONS.md`.
 */
export const permission2Schema = z.enum([
  "battery",
  "brightness",
  "sound",
  "bluetooth",
  "network",
  "commands",
  "apps",
  "casting",
  "keep-awake",
  "notify",
  "web-pages",
  "menus",
  "icon-theme",
  "media",
  "hardware",
  "displays",
  "links",
  "search-files",
  "clipboard-history",
  "notification-center",
  "app-requests",
  "agents",
  "assistant",
  "screen",
  "screen-keyboard",
  "dictation",
  "fill-logins",
  "browser",
  "signed-in-pages",
  "extensions",
  "downloads",
  "plain-keys",
  "files",
  "programs",
  "dbus",
]);

/** Whether a shell may use `permission`. */
export const permissionSwitchSchema = z.object({
  allowed: z.boolean(),
  permission: permission2Schema,
  site: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
});

/**
 * A shell the user runs or ran, and what it may do beyond the everyday, for
 * Settings.
 */
export const knownShellSchema = z.object({
  bundled: z.boolean(),
  folders: z.array(z.string()).optional(),
  name: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  permissions: z.array(permissionSwitchSchema),
  running: z.boolean(),
  spec: z.string(),
});

/** An agent let in now. */
export const connectedAgentSchema = z.object({
  agent: z.string(),
  reach: agentReachSchema,
  session: z.number().int().min(0).max(4_294_967_295),
});

/**
 * An agent the user let reach the whole desk without asking again, until
 * [`SystemRequest::ForgetAgent`].
 */
export const rememberedAgentSchema = z.object({
  agent: z.string(),
  last_used_ms: z.number().int().min(0),
});

/** The agents the desk knows: those let in now, and those let in for good. */
export const knownAgentsSchema = z.object({
  connected: z.array(connectedAgentSchema),
  remembered: z.array(rememberedAgentSchema),
});

/** A client signed in to the desk: one holding a refresh token. */
export const signedInSchema = z.object({
  client: z.string(),
  last_used_ms: z.number().int().min(0),
  name: z.string(),
});

/**
 * How the desk's relay address is doing, for Settings to show; see
 * [`Reach::status`].
 */
export const webStatusSchema = z.object({
  address: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  problem: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  ready: z.boolean(),
});

/** Who is signed in. */
export const assistantAccountSchema = z.union([
  z.object({
    kind: z.literal("unknown"),
  }),
  z.object({
    kind: z.literal("signed-out"),
  }),
  z.object({
    kind: z.literal("signing-in"),
  }),
  z.object({
    email: z
      .string()
      .nullish()
      .transform((value) => value ?? undefined),
    kind: z.literal("signed-in"),
  }),
]);

/** Who runs a model the user has an API key for. */
export const assistantProviderSchema = z.enum([
  "openai",
  "claude",
  "gemini",
  "openrouter",
]);

/** Whose choice the shell a desktop serves is. */
export const trialStateSchema = z.enum(["configured", "trying", "kept"]);

/**
 * The shell a desktop serves and what going back would serve, each by a name
 * for a person to read.
 */
export const shellTrialSchema = z.object({
  back_to: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
  shell: z.string(),
  state: trialStateSchema,
});

/** A desktop the assistant wrote. */
export const madeDesktopSchema = z.object({
  name: z.string(),
  picture: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
});

/** The host's answer to one request, beside the request's `id`. */
export const appReplySchema = z.union([
  z.object({
    config: hostFileSchema.nullish().transform((value) => value ?? undefined),
    evaluated: z
      .string()
      .nullish()
      .transform((value) => value ?? undefined),
    options: z
      .string()
      .nullish()
      .transform((value) => value ?? undefined),
    shell: hostFileSchema.nullish().transform((value) => value ?? undefined),
    system_keyboard: systemKeyboardSchema
      .nullish()
      .transform((value) => value ?? undefined),
    type: z.literal("files"),
  }),
  z.object({
    type: z.literal("written"),
  }),
  z.object({
    offered: z.boolean(),
    type: z.literal("tour_offered"),
  }),
  siteSettingsSchema.extend(
    z.object({
      type: z.literal("site_permissions"),
    }).shape,
  ),
  z.object({
    type: z.literal("stored"),
  }),
  z.object({
    sites: z.array(sitePrivacySchema),
    type: z.literal("site_privacy"),
  }),
  z.object({
    extension: z.string(),
    type: z.literal("loaded_unpacked"),
  }),
  z.object({
    type: z.literal("uninstalled"),
  }),
  z.object({
    path: z
      .string()
      .nullish()
      .transform((value) => value ?? undefined),
    type: z.literal("folder"),
  }),
  z.object({
    ids: z.array(z.string()),
    type: z.literal("config_extensions"),
  }),
  mediaDevicesSchema.extend(
    z.object({
      type: z.literal("media_devices"),
    }).shape,
  ),
  z.object({
    cursors: z.array(installedThemeSchema),
    icons: z.array(installedThemeSchema),
    type: z.literal("themes"),
  }),
  z.object({
    extensions: z.array(shownExtensionSchema),
    type: z.literal("extensions"),
  }),
  browserProfileListSchema.extend(
    z.object({
      type: z.literal("browser_profiles"),
    }).shape,
  ),
  z.object({
    type: z.literal("opened"),
  }),
  z.object({
    items: z.array(historyItemSchema),
    type: z.literal("history"),
  }),
  z.object({
    times: z.array(z.number()),
    type: z.literal("visits"),
  }),
  z.object({
    type: z.literal("deleted"),
  }),
  z.object({
    imported: z.boolean(),
    sources: z.array(importSourceSchema),
    type: z.literal("import_sources"),
  }),
  z.object({
    added: z.number().int().min(0).max(4_294_967_295),
    type: z.literal("imported_history"),
  }),
  z.object({
    type: z.literal("cleared"),
  }),
  z.object({
    sites: z.array(siteDataSchema),
    type: z.literal("site_data"),
  }),
  engineFlagsSchema.extend(
    z.object({
      type: z.literal("engine_flags"),
    }).shape,
  ),
  z.object({
    overrides: z.array(configOverrideSchema),
    type: z.literal("config_overrides"),
  }),
  z.object({
    monitors: z.array(monitorInfoSchema),
    type: z.literal("monitors"),
  }),
  deskKeysSchema.extend(
    z.object({
      type: z.literal("desk_keys"),
    }).shape,
  ),
  z.object({
    shells: z.array(knownShellSchema),
    type: z.literal("shells"),
  }),
  z.object({
    agents: knownAgentsSchema,
    type: z.literal("agents"),
  }),
  z.object({
    type: z.literal("done"),
  }),
  z.object({
    signed_in: z.array(signedInSchema),
    status: webStatusSchema.nullish().transform((value) => value ?? undefined),
    type: z.literal("web_agents"),
  }),
  z.object({
    account: assistantAccountSchema
      .nullish()
      .transform((value) => value ?? undefined),
    keys: z.array(assistantProviderSchema),
    type: z.literal("assistant"),
  }),
  z.object({
    on: z.boolean(),
    type: z.literal("detailed_logging"),
  }),
  z.object({
    path: z.string(),
    type: z.literal("exported_logs"),
    unhidden: z
      .string()
      .nullish()
      .transform((value) => value ?? undefined),
  }),
  shellTrialSchema.extend(
    z.object({
      type: z.literal("shell_trial"),
    }).shape,
  ),
  z.object({
    desktops: z.array(madeDesktopSchema),
    type: z.literal("made_desktops"),
  }),
  z.object({
    type: z.literal("refused"),
    why: z.string(),
  }),
]);
