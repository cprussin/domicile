// `domicile-app-host`, the process the app runs, as Settings uses it: the
// desktop's config and shell files, its site permissions and site data, the
// extensions it loads, configures and uninstalls, and its cameras and microphones. Every reply is
// parsed. The protocol is `domicile_app_host`'s.

import type { AppReply, StartHost } from "@domicile-desktop/app-host-client";
import { spawnedAppHost } from "@domicile-desktop/app-host-client";
import type {
  MediaKind,
  Permission,
  Setting,
  ShellPermissionChange,
  SitePermission,
  SitePrivacyChange,
  Target,
} from "@domicile-desktop/app-host-client/wire-types";

import type { ConfigPath } from "./config-document";

/** Logs Save logs wrote. */
export type ExportedLogs = {
  /** The file. */
  path: string;
  /** What could not be hidden, and why, if anything. */
  unhidden: string | undefined;
};

/** A reply of type `Type`. */
type Reply<Type extends AppReply["type"]> = Extract<AppReply, { type: Type }>;

export const PERMISSIONS = [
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
] as const satisfies readonly Permission[];

export type {
  Permission,
  ShellPermissionChange,
  SitePermission,
  SitePrivacyChange,
  Target,
};

export const SETTINGS = [
  "ask",
  "allow",
  "block",
] as const satisfies readonly Setting[];

export type { Setting };

/** A file the app edits. */
export type HostFile = NonNullable<Reply<"files">["config"]>;

/**
 * A temporary change to the config: `value` in place of what the config has
 * at `path`, `written`, until the desktop stops. `null` is the setting's
 * default, or where the config has nothing.
 */
export type ConfigOverride = {
  path: (string | number)[];
  value: unknown;
  written: unknown;
};

/** Every permission's default and every site's own setting. */
export type SiteSettings = {
  defaults: Record<Permission, Setting>;
  sites: SitePermission[];
};

/**
 * The protections a site turns on or off of its own, beside its ad blocking,
 * each by the config key it overrides.
 */
export const SITE_PROTECTIONS = [
  "block_popups",
  "hide_device_details",
  "remove_tracking_from_links",
  "hide_cookie_banners",
] as const satisfies readonly (keyof SitePrivacy["protections"])[];

/** One of {@link SITE_PROTECTIONS}. */
export type SiteProtection = (typeof SITE_PROTECTIONS)[number];

/**
 * A site with its own ad blocking or protections in a browser profile, as the
 * shield in a browser window keeps them: `block_ads_and_trackers` is
 * `undefined` for a site with only protections of its own. See
 * `docs/architecture/AD-BLOCKING.md`.
 */
export type SitePrivacy = Reply<"site_privacy">["sites"][number];

/** What one host stores: its cookies, and its bytes on disk of every kind. */
export type SiteData = Reply<"site_data">["sites"][number];

/**
 * Chromium's flags as the running engine has them: each flag's options, the
 * first its default, the one `chosen` and the one `running`. `left_out` when
 * the engine started without the chosen ones.
 */
export type EngineFlags = Omit<Reply<"engine_flags">, "type">;

/** One of Chromium's flags. */
export type EngineFlag = EngineFlags["flags"][number];

/** A flag, and the index of the option to set it to. */
export type EngineFlagChoice = {
  flag: string;
  option: number;
  /** The text of a flag that takes some. */
  text?: string | undefined;
};

/** What an agent reaches: the whole desk, or these windows. */
export type AgentReach =
  Reply<"agents">["agents"]["connected"][number]["reach"];

/**
 * The agents in now, each by its session, and those let reach the whole
 * desk without asking, most recently used first.
 */
export type KnownAgents = {
  connected: Reply<"agents">["agents"]["connected"];
  remembered: { agent: string; lastUsedMs: number }[];
};

/**
 * Agents on the web: how the desk's relay address is doing, `undefined`
 * until `domicile mcp --relay` first runs, and the agents signed in, most
 * recently used first.
 */
export type WebAgents = {
  signedIn: { client: string; lastUsedMs: number; name: string }[];
  status: Reply<"web_agents">["status"];
};

/** Whose ChatGPT plan the assistant uses. */
export type AssistantAccount = NonNullable<Reply<"assistant">["account"]>;
/**
 * The desktop's shell: the config's, one on trial or one the user kept, and
 * the shell going back returns to, if any.
 */
export type ShellTrial = {
  backTo: string | undefined;
  shell: string;
  state: Reply<"shell_trial">["state"];
};

/** A desktop the assistant wrote, and a picture of it once it was shown. */
export type MadeDesktop = { name: string; picture: string | undefined };

/** Whose models the assistant can use with the user's own API key. */
export type AssistantProvider = Reply<"assistant">["keys"][number];

/** What the assistant can think with. */
export type AssistantAccess = {
  account: AssistantAccount;
  /** Who the user has an API key for. */
  keys: AssistantProvider[];
};

/** A camera or microphone. */
export type MediaDevice = Reply<"media_devices">["cameras"][number];

/**
 * Each kind's devices, most preferred first. A site that names no device gets
 * the first.
 */
export type MediaDevices = Omit<Reply<"media_devices">, "type">;

/**
 * A lit monitor: every name a profile's `display` can match it by, and whether
 * it is in HDR. `unsupported` when its panel or connector can't show HDR.
 */
export type Monitor = Reply<"monitors">["monitors"][number];

/**
 * The shell's keys and gestures in every mode, each with what its command
 * does, and the shortcuts apps hold in any window. Extensions' are in
 * {@link InstalledExtension}.
 */
export type DeskKeys = Omit<Reply<"desk_keys">, "type">;

/**
 * A shell that is running or that the user agreed to run, with a switch for
 * each permission it is asked about.
 */
export type KnownShell = Reply<"shells">["shells"][number];

/**
 * An extension's chrome://extensions settings, spelled as the config's
 * `extensions.settings`: whether it runs on local files, may run user
 * scripts, and which sites it runs on. A listed extension
 * has each it can use; a change names only those that change.
 */
export type ExtensionSettings = Partial<
  Reply<"extensions">["extensions"][number]["settings"]
>;

/** One of an extension's commands, and the keys that run it. */
export type ExtensionCommand =
  Reply<"extensions">["extensions"][number]["commands"][number];

/** An extension in the browser windows' profile. */
export type InstalledExtension = {
  /** Its action's own first. */
  commands: ExtensionCommand[];
  description: string;
  enabled: boolean;
  icon: string | undefined;
  id: string;
  name: string;
  optionsUrl: string | undefined;
  settings: ExtensionSettings;
  version: string;
};

/**
 * One extension's switch in a browser profile. `locked` when the config
 * switches it, so only the config changes it.
 */
export type ProfileExtension = BrowserProfile["extensions"][number];

/** A browser profile, as the desktop runs it. */
export type BrowserProfile = Reply<"browser_profiles">["profiles"][number];

/**
 * A site that opens in a profile other than the default. `pinned` when the
 * user chose it, from a browser window or Settings; otherwise the config
 * lists it.
 */
export type BrowserSite = Reply<"browser_profiles">["sites"][number];

/** Every browser profile, and where each listed site opens. */
export type BrowserProfiles = {
  /** Where a link opens when no site names a profile. */
  defaultProfile: string;
  /** Where a private window opens when nothing names a profile. */
  defaultPrivateProfile: string;
  profiles: BrowserProfile[];
  sites: BrowserSite[];
};

export type { MediaKind };

/**
 * The files the desktop runs: its config (none when it runs the defaults),
 * the JSON a module config evaluated to, the shell's source (none for a
 * package) and the options it declares (none when it declares none).
 */
export type SettingsFiles = Omit<Reply<"files">, "system_keyboard" | "type"> & {
  systemKeyboard: SystemKeyboard | undefined;
};

/**
 * The keyboard the computer was set up with, which the desktop types on where
 * the config sets no layout.
 */
export type SystemKeyboard = NonNullable<Reply<"files">["system_keyboard"]>;

/** The installed icon and cursor themes, by title. */
export type InstalledThemes = Omit<Reply<"themes">, "type">;

/** A theme: the name the config sets it by, and what it calls itself. */
export type InstalledTheme = InstalledThemes["icons"][number];

/** Another browser's profile, whose history setup can copy. */
export type HistorySource = Pick<
  Reply<"import_sources">["sources"][number],
  "from" | "id" | "profile"
>;

/** What the app asks of the desktop. */
export type SettingsHost = {
  read: () => Promise<SettingsFiles>;
  /** Replaces a file. The host refuses a read-only file and a bad config. */
  write: (file: Target, text: string) => Promise<void>;
  sitePermissions: () => Promise<SiteSettings>;
  /** Stores a site's setting; a permission's default removes it. */
  setSitePermission: (site: SitePermission) => Promise<void>;
  /** Every browser profile's sites with their own ad blocking. */
  sitePrivacy: () => Promise<SitePrivacy[]>;
  /** Sets a site's ad blocking in a profile, or clears it with `null`. */
  setSitePrivacy: (change: SitePrivacyChange) => Promise<void>;
  /** Every host that stores data in browser windows' profile. */
  siteData: () => Promise<SiteData[]>;
  /** Removes everything `host` stores. */
  clearSiteData: (host: string) => Promise<void>;
  /** Every flag Chromium has here, those that can't be changed included. */
  engineFlags: () => Promise<EngineFlags>;
  /**
   * Chooses a flag's option, from the engine's next start. The engine refuses
   * a flag that can't be changed, except back to its default.
   */
  setEngineFlag: (choice: EngineFlagChoice) => Promise<void>;
  /** Puts every flag back to its default, from the engine's next start. */
  resetEngineFlags: () => Promise<void>;
  /** Restarts the engine, which closes every browser window and this app. */
  restartEngine: () => Promise<void>;
  /**
   * Loads the unpacked extension in `directory`, absolute or under `~`, and
   * resolves with its id. It stays until uninstalled.
   */
  loadUnpacked: (directory: string) => Promise<string>;
  /**
   * Shows the desktop's folder picker. Resolves with the folder's absolute
   * path, or `undefined` if the user canceled.
   */
  chooseFolder: () => Promise<string | undefined>;
  /** Uninstalls an extension the config did not install. */
  uninstallExtension: (id: string) => Promise<void>;
  /** The ids of the extensions the config installed, which only it removes. */
  configExtensions: () => Promise<string[]>;
  /** Every extension in the browser windows' profile. */
  extensions: () => Promise<InstalledExtension[]>;
  /**
   * Switches an extension on or off: in every profile, or in `profile` alone.
   * The engine refuses a switch the config sets.
   */
  setExtensionEnabled: (
    id: string,
    enabled: boolean,
    profile?: string,
  ) => Promise<void>;
  /** The browser profiles the desktop runs, and where each listed site opens. */
  browserProfiles: () => Promise<BrowserProfiles>;
  /**
   * Opens `site` in `profile` from now on; the default profile unpins it. The
   * engine refuses a site the config lists.
   */
  pinBrowserSite: (site: string, profile: string) => Promise<void>;
  /** Changes each of `settings` that is set; the engine refuses one `id` cannot use. */
  configureExtension: (
    id: string,
    settings: ExtensionSettings,
  ) => Promise<void>;
  /** Opens `url` in a browser window. */
  openUrl: (url: string) => Promise<void>;
  mediaDevices: () => Promise<MediaDevices>;
  themes: () => Promise<InstalledThemes>;
  /** The lit monitors. */
  monitors: () => Promise<Monitor[]>;
  /** The shell's and apps' keys. */
  deskKeys: () => Promise<DeskKeys>;
  /** The running shells, then the others the user agreed to run. */
  shells: () => Promise<KnownShell[]>;
  /**
   * Changes what a shell may use, at once. Refused when it could not be saved,
   * though the change then holds until the desktop restarts.
   */
  setShellPermission: (change: ShellPermissionChange) => Promise<void>;
  /** The temporary changes to the config, in the order they were made. */
  configOverrides: () => Promise<ConfigOverride[]>;
  /**
   * Lays `value` over the config at `path` until the desktop stops;
   * `undefined` takes the setting back to its default. Resolves with the
   * temporary changes after it. The desktop refuses a value the config would.
   */
  setConfigOverride: (
    path: ConfigPath,
    value: unknown,
  ) => Promise<ConfigOverride[]>;
  /** Ends the temporary changes at or under each of `paths`. */
  resetConfigOverrides: (
    paths: readonly ConfigPath[],
  ) => Promise<ConfigOverride[]>;
  /** Gives device `id` to sites that ask for a `kind` without naming one. */
  setMediaDevice: (kind: MediaKind, id: string) => Promise<void>;
  /** The agents in now, and those remembered. */
  agents: () => Promise<KnownAgents>;
  /** Ends agent session `session`, as the bar's Stop does. */
  stopAgent: (session: number) => Promise<void>;
  /** Makes remembered agent `agent` ask again next time. */
  forgetAgent: (agent: string) => Promise<void>;
  /** Agents on the web: the relay address, and who is signed in. */
  webAgents: () => Promise<WebAgents>;
  /** Signs agent `client` on the web out, so the user must allow it again. */
  signOutWebAgent: (client: string) => Promise<void>;
  /**
   * The assistant's sign-in and API keys, or `undefined` where it is not
   * installed.
   */
  assistant: () => Promise<AssistantAccess | undefined>;
  /** Gives the assistant an API key, or has it forget the one it has. */
  setAssistantKey: (
    provider: AssistantProvider,
    key: string | undefined,
  ) => Promise<void>;
  /** Signs the user out of the assistant. */
  signOutAssistant: () => Promise<void>;
  /** Has the desk try for its certificate again now, not when it would. */
  retryWebAgents: () => Promise<void>;
  /** Whether the desktop logs everything at debug, until it restarts. */
  detailedLogging: () => Promise<boolean>;
  /** Turns detailed logging on, or back to the starting levels. */
  setDetailedLogging: (on: boolean) => Promise<boolean>;
  /**
   * Saves the desktop's logs to Downloads, hiding web addresses and window
   * titles if `redact`.
   */
  exportLogs: (redact: boolean) => Promise<ExportedLogs>;
  /** Opens the Downloads folder Save logs writes to. */
  openDownloads: () => Promise<void>;
  /** Setup was finished or skipped, so no login opens it again. */
  finishSetup: () => Promise<void>;
  /**
   * Fills the screen with the focused window, on a shell with a command for
   * it.
   */
  fillScreen: () => Promise<void>;
  /** Whether the running shell has a tour. */
  tourOffered: () => Promise<boolean>;
  startTour: () => Promise<void>;
  /** The other browsers' profiles on this computer. */
  importSources: () => Promise<HistorySource[]>;
  /** Copies `source`'s history here. Resolves with how many visits it added. */
  importHistory: (source: string) => Promise<number>;
  /** The desktop's shell. */
  shellTrial: () => Promise<ShellTrial>;
  /**
   * Switches the desktop to the shell in `name` on npm at `version`, until
   * the user keeps it or goes back, on a card Domicile draws. Windows stay
   * open. A shell they never ran is asked about first, and a no changes
   * nothing.
   */
  tryShell: (name: string, version: string) => Promise<ShellTrial>;
  /** Goes back from the shell the user kept. */
  leaveShell: () => Promise<ShellTrial>;
  /** The desktops the assistant wrote. */
  madeDesktops: () => Promise<MadeDesktop[]>;
  /** {@link tryShell} for one of them. */
  tryMadeDesktop: (name: string) => Promise<ShellTrial>;
  /** Opens the folder one of them is in. */
  openMadeDesktop: (name: string) => Promise<void>;
  /** Runs Domicile's own shell from now on, in place of any other. */
  useManganese: () => Promise<ShellTrial>;
  /** Calls `listener` when a file changes on disk. Returns an unsubscribe. */
  onChange: (listener: () => void) => () => void;
};

/**
 * The host as a process the app spawns, speaking framed JSON on its stdin and
 * stdout. It starts on the first request, and again after it ends.
 */
export const spawnedHost = (spawn: StartHost): SettingsHost => {
  const changes = new Set<() => void>();
  const { ask, start } = spawnedAppHost({
    onEvent: (event) => {
      // An import's progress is not a change to the settings.
      if (event.type === "changed") {
        for (const listener of changes) {
          listener();
        }
      }
    },
    spawn,
  });

  return {
    agents: async () => {
      const { agents } = await ask({ type: "agents" }, "agents");
      return {
        connected: agents.connected,
        remembered: agents.remembered.map(({ agent, last_used_ms }) => ({
          agent,
          lastUsedMs: last_used_ms,
        })),
      };
    },
    assistant: async () => {
      const { account, keys } = await ask({ type: "assistant" }, "assistant");
      return account === undefined ? undefined : { account, keys };
    },
    browserProfiles: async () => {
      const reply = await ask({ type: "browser_profiles" }, "browser_profiles");
      return {
        defaultPrivateProfile: reply.default_private_profile,
        defaultProfile: reply.default_profile,
        profiles: reply.profiles,
        sites: reply.sites,
      };
    },
    chooseFolder: async () => {
      const reply = await ask({ type: "choose_folder" }, "folder");
      return reply.path;
    },
    clearSiteData: async (host) => {
      await ask({ host, type: "clear_site_data" }, "cleared");
    },
    configExtensions: async () => {
      const reply = await ask(
        { type: "config_extensions" },
        "config_extensions",
      );
      return reply.ids;
    },
    configOverrides: async () =>
      overridesOf(await ask({ type: "config_overrides" }, "config_overrides")),
    configureExtension: async (extension, settings) => {
      await ask(
        {
          extension,
          settings,
          type: "configure_extension",
        },
        "stored",
      );
    },
    deskKeys: async () => {
      const { apps, shell } = await ask({ type: "desk_keys" }, "desk_keys");
      return { apps, shell };
    },
    detailedLogging: async () => {
      const reply = await ask({ type: "detailed_logging" }, "detailed_logging");
      return reply.on;
    },
    engineFlags: async () => {
      const { flags, left_out } = await ask(
        { type: "engine_flags" },
        "engine_flags",
      );
      return { flags, left_out };
    },
    exportLogs: async (redact) => {
      const reply = await ask({ redact, type: "export_logs" }, "exported_logs");
      return { path: reply.path, unhidden: reply.unhidden };
    },
    extensions: async () => {
      const reply = await ask({ type: "extensions" }, "extensions");
      return reply.extensions.map(
        ({
          commands,
          description,
          enabled,
          icon,
          id,
          name,
          options_url,
          settings,
          version,
        }) => ({
          commands,
          description,
          enabled,
          icon,
          id,
          name,
          optionsUrl: options_url,
          settings,
          version,
        }),
      );
    },
    fillScreen: async () => {
      await ask({ type: "fill_screen" }, "done");
    },
    finishSetup: async () => {
      await ask({ type: "finish_setup" }, "done");
    },
    forgetAgent: async (agent) => {
      await ask({ agent, type: "forget_agent" }, "done");
    },
    importHistory: async (source) => {
      const reply = await ask(
        { source, type: "import_history" },
        "imported_history",
      );
      return reply.added;
    },
    importSources: async () => {
      const reply = await ask({ type: "import_sources" }, "import_sources");
      return reply.sources;
    },
    leaveShell: async () =>
      trialOf(await ask({ type: "leave_shell" }, "shell_trial")),
    loadUnpacked: async (directory) => {
      const reply = await ask(
        { directory, type: "load_unpacked" },
        "loaded_unpacked",
      );
      return reply.extension;
    },
    madeDesktops: async () => {
      const reply = await ask({ type: "made_desktops" }, "made_desktops");
      return reply.desktops;
    },
    mediaDevices: async () => {
      const reply = await ask({ type: "media_devices" }, "media_devices");
      return { cameras: reply.cameras, microphones: reply.microphones };
    },
    monitors: async () => {
      const reply = await ask({ type: "monitors" }, "monitors");
      return reply.monitors;
    },
    onChange: (listener) => {
      changes.add(listener);
      start();
      return () => {
        changes.delete(listener);
      };
    },
    openDownloads: async () => {
      await ask({ type: "open_downloads" }, "opened");
    },
    openMadeDesktop: async (name) => {
      await ask({ name, type: "open_made_desktop" }, "opened");
    },
    openUrl: async (url) => {
      await ask({ type: "open_url", url }, "opened");
    },
    pinBrowserSite: async (site, profile) => {
      await ask({ profile, site, type: "pin_browser_site" }, "stored");
    },
    read: async () => {
      const { config, evaluated, options, shell, system_keyboard } = await ask(
        { type: "read" },
        "files",
      );
      return {
        config,
        evaluated,
        options,
        shell,
        systemKeyboard: system_keyboard,
      };
    },
    resetConfigOverrides: async (paths) =>
      overridesOf(
        await ask(
          { paths, type: "reset_config_overrides" },
          "config_overrides",
        ),
      ),
    resetEngineFlags: async () => {
      await ask({ type: "reset_engine_flags" }, "stored");
    },
    restartEngine: async () => {
      await ask({ type: "restart_engine" }, "done");
    },
    retryWebAgents: async () => {
      await ask({ type: "retry_web_agents" }, "done");
    },
    setAssistantKey: async (provider, key) => {
      await ask({ key, provider, type: "set_assistant_key" }, "done");
    },
    setConfigOverride: async (path, value) =>
      overridesOf(
        await ask(
          {
            path,
            type: "set_config_override",
            value: JSON.stringify(value ?? null),
          },
          "config_overrides",
        ),
      ),
    setDetailedLogging: async (on) => {
      const reply = await ask(
        { on, type: "set_detailed_logging" },
        "detailed_logging",
      );
      return reply.on;
    },
    setEngineFlag: async (choice) => {
      await ask({ ...choice, type: "set_engine_flag" }, "stored");
    },
    setExtensionEnabled: async (extension, enabled, profile) => {
      await ask(
        {
          enabled,
          extension,
          ...(profile === undefined ? {} : { profile }),
          type: "set_extension_enabled",
        },
        "stored",
      );
    },
    setMediaDevice: async (kind, device) => {
      await ask({ device, kind, type: "set_media_device" }, "stored");
    },
    setShellPermission: async (change) => {
      await ask({ change, type: "set_shell_permission" }, "stored");
    },
    setSitePermission: async (site) => {
      await ask({ site, type: "set_site_permission" }, "stored");
    },
    setSitePrivacy: async (change) => {
      await ask({ change, type: "set_site_privacy" }, "stored");
    },
    shells: async () => {
      const reply = await ask({ type: "shells" }, "shells");
      return reply.shells;
    },
    shellTrial: async () =>
      trialOf(await ask({ type: "shell_trial" }, "shell_trial")),
    signOutAssistant: async () => {
      await ask({ type: "sign_out_assistant" }, "done");
    },
    signOutWebAgent: async (client) => {
      await ask({ client, type: "sign_out_web_agent" }, "done");
    },
    siteData: async () => {
      const reply = await ask({ type: "site_data" }, "site_data");
      return reply.sites;
    },
    sitePermissions: async () => {
      const reply = await ask({ type: "site_permissions" }, "site_permissions");
      return { defaults: everyDefault(reply.defaults), sites: reply.sites };
    },
    sitePrivacy: async () => {
      const reply = await ask({ type: "site_privacy" }, "site_privacy");
      return reply.sites;
    },
    startTour: async () => {
      await ask({ type: "start_tour" }, "done");
    },
    stopAgent: async (session) => {
      await ask({ session, type: "stop_agent" }, "done");
    },
    themes: async () => {
      const { cursors, icons } = await ask({ type: "themes" }, "themes");
      return { cursors, icons };
    },
    tourOffered: async () => {
      const reply = await ask({ type: "tour_offered" }, "tour_offered");
      return reply.offered;
    },
    tryMadeDesktop: async (name) =>
      trialOf(await ask({ name, type: "try_made_desktop" }, "shell_trial")),
    tryShell: async (name, version) =>
      trialOf(
        await ask({ package: name, type: "try_shell", version }, "shell_trial"),
      ),
    uninstallExtension: async (extension) => {
      await ask({ extension, type: "uninstall_extension" }, "uninstalled");
    },
    useManganese: async () =>
      trialOf(await ask({ type: "use_manganese" }, "shell_trial")),
    webAgents: async () => {
      const { signed_in, status } = await ask(
        { type: "web_agents" },
        "web_agents",
      );
      return {
        signedIn: signed_in.map(({ client, last_used_ms, name }) => ({
          client,
          lastUsedMs: last_used_ms,
          name,
        })),
        status,
      };
    },
    write: async (file, text) => {
      await ask({ file, text, type: "write" }, "written");
    },
  };
};

const trialOf = ({
  back_to,
  shell,
  state,
}: Reply<"shell_trial">): ShellTrial => ({ backTo: back_to, shell, state });

/** The overrides in `reply`, each value read from its JSON. */
const overridesOf = (reply: Reply<"config_overrides">): ConfigOverride[] =>
  reply.overrides.map(({ path, value, written }) => ({
    path,
    value: JSON.parse(value),
    written: JSON.parse(written),
  }));

/**
 * `defaults` with every permission's. The engine sends each, so one missing
 * is its bug, and fails here rather than showing a setting it did not send.
 */
const everyDefault = (
  defaults: Reply<"site_permissions">["defaults"],
): Record<Permission, Setting> =>
  Object.fromEntries(
    PERMISSIONS.map((permission) => {
      const setting = defaults[permission];
      if (setting === undefined) {
        throw new Error(`the desktop sent no default for ${permission}`);
      } else {
        return [permission, setting];
      }
    }),
  ) as Record<Permission, Setting>;
