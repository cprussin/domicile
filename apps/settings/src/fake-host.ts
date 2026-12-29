// An in-memory stand-in for the settings host, for the app's tests.

import type { ConfigPath } from "./config-document";
import { parseDocument, valueAt } from "./config-document";
import type {
  AssistantAccess,
  BrowserProfiles,
  ConfigOverride,
  DeskKeys,
  EngineFlag,
  EngineFlags,
  ExtensionSettings,
  HistorySource,
  InstalledExtension,
  InstalledThemes,
  KnownAgents,
  KnownShell,
  MadeDesktop,
  MediaDevices,
  Monitor,
  SettingsFiles,
  SettingsHost,
  ShellPermissionChange,
  ShellTrial,
  SiteData,
  SitePrivacy,
  SiteProtection,
  SiteSettings,
  Target,
  WebAgents,
} from "./host";

/** What a fake host starts with. */
export type FakeHostState = {
  files: SettingsFiles;
  /** The folder the picker returns, or `undefined` for a canceled one. */
  chosen: string | undefined;
  /** The ids the engine says the config installed. */
  configExtensions: string[];
  /** The extensions in the profile, which switches change. */
  installed: InstalledExtension[];
  /** Who holds each of these keys, which no command can take. */
  heldKeys?: Record<string, string> | undefined;
  sites: SiteSettings;
  /** The sites with their own ad blocking; none by default. */
  sitePrivacy?: SitePrivacy[] | undefined;
  /** The hosts that store data, which clearing one removes. */
  siteData: SiteData[];
  media: MediaDevices;
  /** The installed icon and cursor themes; none by default. */
  themes?: InstalledThemes | undefined;
  /** The lit monitors; none by default. */
  monitors?: Monitor[] | undefined;
  /** The shell's and apps' keys; none by default. */
  deskKeys?: DeskKeys | undefined;
  /** The shells running and agreed to; none by default. */
  shells?: KnownShell[] | undefined;
  /** The agents in now and remembered; none by default. */
  agents?: KnownAgents | undefined;
  /** Agents on the web; no status and nobody signed in by default. */
  webAgents?: WebAgents | undefined;
  /** The assistant's sign-in and API keys; not installed by default. */
  assistant?: AssistantAccess | undefined;
  /** The browser profiles the engine runs; one default profile if unset. */
  profiles?: BrowserProfiles | undefined;
  /** Whether detailed logging is on; off by default. */
  detailed?: boolean | undefined;
  /** The temporary changes to the config; none by default. */
  overrides?: ConfigOverride[] | undefined;
  /** Chromium's flags; none by default. */
  flags?: EngineFlags | undefined;
  /** Other browsers' profiles; none by default. */
  historySources?: HistorySource[] | undefined;
  /** Whether the shell has a tour; it has none by default. */
  tour?: boolean | undefined;
  /** The desktops the assistant wrote; none by default. */
  madeDesktops?: MadeDesktop[] | undefined;
  /** The desktop's shell; Manganese, as configured, by default. */
  trial?: ShellTrial | undefined;
  /** The reason every write is refused, if any. */
  refuse?: string | undefined;
};

/**
 * A host over `state`, which writes change; `writes`, `opened` and the rest
 * record each request.
 */
export const fakeHost = (initial: FakeHostState) => {
  // Its own copy, which each write replaces a part of: the test reads it back
  // as `state`.
  const state = structuredClone(initial);
  const changes = new Set<() => void>();
  /** What the config file (or the evaluated module) has at `path`. */
  const writtenAt = (path: ConfigPath): unknown => {
    const text = state.files.evaluated ?? state.files.config?.text ?? "{}";
    // A Nix config, which the fake does not evaluate, has nothing.
    const document = parseDocument(text).unwrapOr({});
    return valueAt(document, path) ?? null;
  };
  const writes: { file: Target; text: string }[] = [];
  const loaded: string[] = [];
  const uninstalled: string[] = [];
  const opened: string[] = [];
  /** Each change to an extension's settings. */
  const configured: { id: string; settings: ExtensionSettings }[] = [];
  /** Each folder the picker returned. */
  const chosen: (string | undefined)[] = [];
  /** Each extension switched in one profile. */
  const switched: { id: string; enabled: boolean; profile: string }[] = [];
  /** Each site pinned to a profile. */
  const pinned: { site: string; profile: string }[] = [];
  /** How many times Try again asked the desk for a certificate now. */
  const restarted = { times: 0 };
  const retried = { times: 0 };
  /** Each Save logs, by whether it hid addresses and titles. */
  const exported: boolean[] = [];
  /** What setup asked for, in order. */
  const setupAsked: ("fill_screen" | "finish" | "tour")[] = [];
  /** Each history source copied. */
  const imported: string[] = [];
  /** How many times Downloads was opened. */
  const downloadsOpened = { times: 0 };
  /** Each made desktop whose folder was opened. */
  const foldersOpened: string[] = [];
  /** Each shell tried, by its package and version, or a made one's name. */
  const tried: string[] = [];
  const trial = (): ShellTrial =>
    state.trial ?? {
      backTo: undefined,
      shell: "Manganese",
      state: "configured",
    };
  const onTrial = (next: ShellTrial) => {
    state.trial = next;
    return Promise.resolve(structuredClone(next));
  };
  const host: SettingsHost = {
    agents: () =>
      Promise.resolve(
        structuredClone(state.agents ?? { connected: [], remembered: [] }),
      ),
    assistant: () => Promise.resolve(structuredClone(state.assistant)),
    browserProfiles: () =>
      Promise.resolve(
        structuredClone(
          state.profiles ?? {
            defaultPrivateProfile: "private",
            defaultProfile: "default",
            profiles: [],
            sites: [],
          },
        ),
      ),
    chooseFolder: () => {
      chosen.push(state.chosen);
      return Promise.resolve(state.chosen);
    },
    clearSiteData: (cleared) => {
      state.siteData = state.siteData.filter(({ host }) => host !== cleared);
      return Promise.resolve();
    },
    configExtensions: () => Promise.resolve([...state.configExtensions]),
    configOverrides: () =>
      Promise.resolve(structuredClone(state.overrides ?? [])),
    configureExtension: (id, settings) => {
      const found = state.installed.find((extension) => extension.id === id);
      if (found === undefined) {
        throw new Error(`No extension ${id}`);
      } else {
        const { commands = {}, ...rest } = structuredClone(settings);
        const taken = Object.values(commands).find(
          (keys) => state.heldKeys?.[keys] !== undefined,
        );
        if (taken !== undefined) {
          return Promise.reject(
            new Error(`${taken} is taken by ${state.heldKeys?.[taken]}`),
          );
        }
        for (const [index, command] of found.commands.entries()) {
          const keys = commands[command.name];
          if (keys !== undefined) {
            found.commands.splice(index, 1, {
              ...command,
              blocked: undefined,
              keys,
            });
          }
        }
        configured.push({ id, settings: structuredClone(settings) });
        found.settings = { ...found.settings, ...rest };
        return Promise.resolve();
      }
    },
    deskKeys: () =>
      Promise.resolve(
        structuredClone(state.deskKeys ?? { apps: [], shell: [] }),
      ),
    detailedLogging: () => Promise.resolve(state.detailed ?? false),
    engineFlags: () =>
      Promise.resolve(
        structuredClone(state.flags ?? { flags: [], left_out: false }),
      ),
    exportLogs: (redact) => {
      exported.push(redact);
      return Promise.resolve({
        path: "/home/me/Downloads/domicile-logs-2026-11-27-091203.txt",
        unhidden: undefined,
      });
    },
    extensions: () => Promise.resolve(structuredClone(state.installed)),
    fillScreen: () => {
      setupAsked.push("fill_screen");
      return Promise.resolve();
    },
    finishSetup: () => {
      setupAsked.push("finish");
      return Promise.resolve();
    },
    forgetAgent: (agent) => {
      if (state.agents !== undefined) {
        state.agents = {
          ...state.agents,
          remembered: state.agents.remembered.filter(
            (remembered) => remembered.agent !== agent,
          ),
        };
      }
      return Promise.resolve();
    },
    importHistory: (source) => {
      if (state.refuse === undefined) {
        imported.push(source);
        return Promise.resolve(1000);
      } else {
        return Promise.reject(new Error(state.refuse));
      }
    },
    importSources: () =>
      Promise.resolve(structuredClone(state.historySources ?? [])),
    leaveShell: () =>
      onTrial({
        backTo: undefined,
        shell: trial().backTo ?? trial().shell,
        state: "configured",
      }),
    // The folder holds one extension, which loads off in every profile.
    loadUnpacked: (directory) => {
      loaded.push(directory);
      const id = "c".repeat(32);
      if (!state.installed.some((extension) => extension.id === id)) {
        state.installed.push({
          commands: [],
          description: "",
          enabled: true,
          icon: undefined,
          id,
          name: "My Extension",
          optionsUrl: undefined,
          settings: {},
          version: "0.1",
        });
        for (const profile of state.profiles?.profiles ?? []) {
          profile.extensions.push({ enabled: false, id, locked: false });
        }
      }
      return Promise.resolve(id);
    },
    madeDesktops: () =>
      Promise.resolve(structuredClone(state.madeDesktops ?? [])),
    mediaDevices: () => Promise.resolve(structuredClone(state.media)),
    monitors: () => Promise.resolve(structuredClone(state.monitors ?? [])),
    onChange: (listener) => {
      changes.add(listener);
      return () => {
        changes.delete(listener);
      };
    },
    openDownloads: () => {
      downloadsOpened.times += 1;
      return Promise.resolve();
    },
    openMadeDesktop: (name) => {
      foldersOpened.push(name);
      return Promise.resolve();
    },
    openUrl: (url) => {
      opened.push(url);
      return Promise.resolve();
    },
    pinBrowserSite: (site, profile) => {
      pinned.push({ profile, site });
      const profiles = state.profiles;
      if (profiles !== undefined) {
        const others = profiles.sites.filter((each) => each.site !== site);
        state.profiles = {
          ...profiles,
          sites:
            profile === profiles.defaultProfile
              ? others
              : [...others, { pinned: true, profile, site }],
        };
      }
      return Promise.resolve();
    },
    read: () => Promise.resolve(structuredClone(state.files)),
    resetConfigOverrides: (paths) => {
      state.overrides = (state.overrides ?? []).filter(
        ({ path }) => !paths.some((under) => startsWith(path, under)),
      );
      return Promise.resolve(structuredClone(state.overrides));
    },
    resetEngineFlags: () => {
      state.flags = {
        flags: (state.flags?.flags ?? []).map(atDefault),
        left_out: state.flags?.left_out ?? false,
      };
      return Promise.resolve();
    },
    restartEngine: () => {
      restarted.times += 1;
      return Promise.resolve();
    },
    retryWebAgents: () => {
      retried.times += 1;
      return Promise.resolve();
    },
    setAssistantKey: (provider, key) => {
      if (state.assistant !== undefined) {
        const others = state.assistant.keys.filter((kept) => kept !== provider);
        state.assistant = {
          ...state.assistant,
          keys: key === undefined ? others : others.concat(provider),
        };
      }
      return Promise.resolve();
    },
    setConfigOverride: (path, value) => {
      if (state.refuse === undefined) {
        const written = writtenAt(path);
        const others = (state.overrides ?? []).filter(
          (change) => !startsWith(change.path, path),
        );
        // As the compositor does, the file's own value ends the change.
        state.overrides =
          JSON.stringify(value ?? null) === JSON.stringify(written)
            ? others
            : [...others, { path: [...path], value: value ?? null, written }];
        return Promise.resolve(structuredClone(state.overrides));
      } else {
        return Promise.reject(new Error(state.refuse));
      }
    },
    setDetailedLogging: (on) => {
      state.detailed = on;
      return Promise.resolve(on);
    },
    setEngineFlag: ({ flag, option, text }) => {
      state.flags = {
        flags: (state.flags?.flags ?? []).map((each) =>
          each.id === flag ? { ...each, chosen: option, text } : each,
        ),
        left_out: state.flags?.left_out ?? false,
      };
      return Promise.resolve();
    },
    setExtensionEnabled: (id, enabled, profile) => {
      if (profile !== undefined) {
        switched.push({ enabled, id, profile });
        const profiles = state.profiles;
        const found = profiles?.profiles
          .find((each) => each.id === profile)
          ?.extensions.find((extension) => extension.id === id);
        if (profiles === undefined || found === undefined) {
          throw new Error(`No extension ${id} in ${profile}`);
        }
        state.profiles = {
          ...profiles,
          profiles: profiles.profiles.map((each) =>
            each.id === profile
              ? {
                  ...each,
                  extensions: each.extensions.map((extension) =>
                    extension.id === id ? { ...extension, enabled } : extension,
                  ),
                }
              : each,
          ),
        };
        return Promise.resolve();
      }
      if (state.installed.some((extension) => extension.id === id)) {
        state.installed = state.installed.map((extension) =>
          extension.id === id ? { ...extension, enabled } : extension,
        );
        return Promise.resolve();
      } else {
        throw new Error(`No extension ${id}`);
      }
    },
    setMediaDevice: (kind, id) => {
      const list = kind === "camera" ? "cameras" : "microphones";
      const preferred = state.media[list].filter((device) => device.id === id);
      const others = state.media[list].filter((device) => device.id !== id);
      state.media = { ...state.media, [list]: [...preferred, ...others] };
      return Promise.resolve();
    },
    setShellPermission: (change) => {
      state.shells = state.shells?.map((known) =>
        known.spec === change.shell ? changed(known, change) : known,
      );
      return state.refuse === undefined
        ? Promise.resolve()
        : Promise.reject(new Error(state.refuse));
    },
    setSitePermission: (site) => {
      const others = state.sites.sites.filter(
        (stored) =>
          stored.origin !== site.origin ||
          stored.permission !== site.permission,
      );
      state.sites = {
        ...state.sites,
        sites:
          site.setting === state.sites.defaults[site.permission]
            ? others
            : [...others, site],
      };
      return Promise.resolve();
    },
    setSitePrivacy: (change) => {
      const kept = (state.sitePrivacy ?? []).find(
        (site) => site.profile === change.profile && site.site === change.site,
      );
      const others = (state.sitePrivacy ?? []).filter((site) => site !== kept);
      const protections: SitePrivacy["protections"] = {
        ...kept?.protections,
      };
      for (const [protection, on] of Object.entries(
        change.protections ?? {},
      ) as [SiteProtection, boolean | null][]) {
        if (on === null) {
          delete protections[protection];
        } else {
          protections[protection] = on;
        }
      }
      const changed: SitePrivacy = {
        block_ads_and_trackers:
          change.block_ads_and_trackers === undefined
            ? kept?.block_ads_and_trackers
            : (change.block_ads_and_trackers ?? undefined),
        hidden: (kept?.hidden ?? []).filter(
          ({ selector }) => !(change.show ?? []).includes(selector),
        ),
        profile: change.profile,
        protections,
        site: change.site,
      };
      // As the engine: a site with nothing of its own isn't kept.
      state.sitePrivacy =
        changed.block_ads_and_trackers === undefined &&
        Object.keys(protections).length === 0 &&
        changed.hidden.length === 0
          ? others
          : [...others, changed];
      return Promise.resolve();
    },
    shells: () => Promise.resolve(structuredClone(state.shells ?? [])),
    shellTrial: () => Promise.resolve(structuredClone(trial())),
    signOutAssistant: () => {
      if (state.assistant !== undefined) {
        state.assistant.account = { kind: "signed-out" };
      }
      return Promise.resolve();
    },
    signOutWebAgent: (client) => {
      if (state.webAgents !== undefined) {
        state.webAgents = {
          ...state.webAgents,
          signedIn: state.webAgents.signedIn.filter(
            (signedIn) => signedIn.client !== client,
          ),
        };
      }
      return Promise.resolve();
    },
    siteData: () => Promise.resolve(structuredClone(state.siteData)),
    sitePermissions: () => Promise.resolve(structuredClone(state.sites)),
    sitePrivacy: () =>
      Promise.resolve(structuredClone(state.sitePrivacy ?? [])),
    startTour: () => {
      setupAsked.push("tour");
      return Promise.resolve();
    },
    stopAgent: (session) => {
      if (state.agents !== undefined) {
        state.agents = {
          ...state.agents,
          connected: state.agents.connected.filter(
            (connected) => connected.session !== session,
          ),
        };
      }
      return Promise.resolve();
    },
    themes: () =>
      Promise.resolve(
        structuredClone(state.themes ?? { cursors: [], icons: [] }),
      ),
    tourOffered: () => Promise.resolve(state.tour ?? false),
    tryMadeDesktop: (name) => {
      tried.push(name);
      return state.refuse === undefined
        ? onTrial({ backTo: trial().shell, shell: name, state: "trying" })
        : Promise.reject(new Error(state.refuse));
    },
    tryShell: (name, version) => {
      tried.push(`${name}@${version}`);
      return state.refuse === undefined
        ? onTrial({ backTo: trial().shell, shell: name, state: "trying" })
        : Promise.reject(new Error(state.refuse));
    },
    uninstallExtension: (id) => {
      uninstalled.push(id);
      return Promise.resolve();
    },
    useManganese: () =>
      onTrial({ backTo: undefined, shell: "Manganese", state: "configured" }),
    webAgents: () =>
      Promise.resolve(
        structuredClone(state.webAgents ?? { signedIn: [], status: undefined }),
      ),
    write: (file, text) => {
      if (state.refuse === undefined) {
        writes.push({ file, text });
        const current = state.files[file];
        if (current === undefined) {
          throw new Error(`The fake has no ${file} to write`);
        } else {
          state.files = { ...state.files, [file]: { ...current, text } };
          return Promise.resolve();
        }
      } else {
        return Promise.reject(new Error(state.refuse));
      }
    },
  };
  /** Tells the app a file changed on disk. */
  const change = () => {
    for (const listener of changes) {
      listener();
    }
  };
  return {
    change,
    chosen,
    configured,
    downloadsOpened,
    exported,
    foldersOpened,
    host,
    imported,
    loaded,
    opened,
    pinned,
    restarted,
    retried,
    setupAsked,
    state,
    switched,
    tried,
    uninstalled,
    writes,
  };
};

/** Whether `path` is `under` or below it. */
const startsWith = (path: ConfigPath, under: ConfigPath) =>
  under.every((key, at) => path[at] === key);

const atDefault = (flag: EngineFlag): EngineFlag => ({
  ...flag,
  chosen: 0,
  text: undefined,
});

/** `known` after the user's `change`. */
const changed = (
  known: KnownShell,
  change: ShellPermissionChange,
): KnownShell => {
  switch (change.kind) {
    case "switch": {
      const { allowed, permission, site } = change;
      return {
        ...known,
        permissions: known.permissions.map((each) =>
          each.permission === permission && each.site === site
            ? { ...each, allowed }
            : each,
        ),
      };
    }
    case "take_folder":
      return {
        ...known,
        folders: known.folders?.filter((folder) => folder !== change.folder),
      };
  }
};
