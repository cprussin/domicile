import { describe, expect, it } from "bun:test";
import {
  settled,
  started as startedOver,
} from "@domicile-desktop/app-host-client/fake";

import type { SettingsHost, SitePermission } from "./host";
import { spawnedHost } from "./host";

/** The host over fake processes, with what it already asked. */
const started = <T>(ask: (host: SettingsHost) => T) =>
  startedOver(spawnedHost, ask);

const DEFAULTS = {
  "automatic-downloads": "ask",
  camera: "ask",
  clipboard: "ask",
  "idle-detection": "ask",
  "local-fonts": "ask",
  location: "ask",
  microphone: "ask",
  midi: "ask",
  notifications: "allow",
  "window-management": "ask",
} as const;

const FILES = {
  config: {
    path: "/home/me/.config/domicile/domicile.json",
    text: "{}",
    writable: true,
  },
  evaluated: null,
  options: '{"gaps":{"kind":"number","label":"Gaps","default":8}}',
  shell: null,
  system_keyboard: {
    xkb_layout: "de",
    xkb_model: "pc105",
    xkb_options: [],
    xkb_variant: "",
  },
};

describe(spawnedHost, () => {
  describe("requests", () => {
    it("reads the files, matching the reply to its request", async () => {
      const { asked, hosts } = await started((host) => host.read());
      expect(hosts[0]?.sent).toEqual([{ id: 1, type: "read" }]);
      hosts[0]?.answer({ id: 1, type: "files", ...FILES });
      expect(await asked).toEqual({
        config: FILES.config,
        evaluated: undefined,
        options: FILES.options,
        shell: undefined,
        systemKeyboard: FILES.system_keyboard,
      });
    });

    it("rejects with the host's reason when it refuses", async () => {
      const { asked, hosts } = await started((host) =>
        host.write("shell", "x"),
      );
      expect(hosts[0]?.sent).toEqual([
        { file: "shell", id: 1, text: "x", type: "write" },
      ]);
      hosts[0]?.answer({
        id: 1,
        type: "refused",
        why: "shell.ts is read-only",
      });
      await expect(asked).rejects.toThrow("shell.ts is read-only");
    });

    it("lists and sets site permissions", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.sitePermissions(),
      );
      const sites: SitePermission[] = [
        {
          origin: "https://meet.example",
          permission: "camera",
          setting: "allow",
        },
      ];
      hosts[0]?.answer({
        defaults: DEFAULTS,
        id: 1,
        sites,
        type: "site_permissions",
      });
      expect(await asked).toEqual({ defaults: DEFAULTS, sites });

      const site = {
        origin: "https://meet.example",
        permission: "camera",
        setting: "block",
      } as const;
      const stored = host.setSitePermission(site);
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        site,
        type: "set_site_permission",
      });
      hosts[0]?.answer({ id: 2, type: "stored" });
      await stored;
    });

    it("lists and sets the sites' ad blocking", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.sitePrivacy(),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 1,
        type: "site_privacy",
      });
      const nytimes = {
        block_ads_and_trackers: "off" as const,
        hidden: [{ name: "Newsletter", selector: ".promo" }],
        profile: "work",
        protections: {},
        site: "nytimes.com",
      };
      const zoom = {
        block_ads_and_trackers: null,
        hidden: [],
        profile: "work",
        protections: { hide_device_details: false },
        site: "zoom.us",
      };
      hosts[0]?.answer({ id: 1, sites: [nytimes, zoom], type: "site_privacy" });
      // A site with only protections of its own has no ad blocking.
      expect(await asked).toEqual([
        nytimes,
        { ...zoom, block_ads_and_trackers: undefined },
      ]);

      const change = {
        block_ads_and_trackers: null,
        profile: "work",
        site: "nytimes.com",
      };
      const stored = host.setSitePrivacy(change);
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        change,
        id: 2,
        type: "set_site_privacy",
      });
      hosts[0]?.answer({ id: 2, type: "stored" });
      await stored;
    });

    it("lists, sets and resets temporary changes to the config", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.configOverrides(),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 1,
        type: "config_overrides",
      });
      const dark = [
        { path: ["theme", "mode"], value: '"dark"', written: '"light"' },
      ];
      hosts[0]?.answer({
        id: 1,
        overrides: dark,
        type: "config_overrides",
      });
      expect(await asked).toEqual([
        { path: ["theme", "mode"], value: "dark", written: "light" },
      ]);

      const set = host.setConfigOverride(["browser", "order", 0], undefined);
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        path: ["browser", "order", 0],
        type: "set_config_override",
        value: "null",
      });
      hosts[0]?.answer({ id: 2, overrides: [], type: "config_overrides" });
      expect(await set).toEqual([]);

      const reset = host.resetConfigOverrides([["theme"]]);
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 3,
        paths: [["theme"]],
        type: "reset_config_overrides",
      });
      hosts[0]?.answer({ id: 3, overrides: [], type: "config_overrides" });
      expect(await reset).toEqual([]);
    });

    it("lists the shells and changes what one may use", async () => {
      const { asked, hosts } = await started((host) => host.shells());
      const shells = [
        {
          bundled: false,
          name: "Harbor",
          permissions: [
            { allowed: true, permission: "screen" as const, site: undefined },
          ],
          running: true,
          spec: "github:harbor/shell",
        },
      ];
      hosts[0]?.answer({ id: 1, shells, type: "shells" });
      expect(await asked).toEqual(shells);

      const change = {
        allowed: false,
        kind: "switch" as const,
        permission: "screen" as const,
        shell: "github:harbor/shell",
        site: undefined,
      };
      const set = await started((host) => host.setShellPermission(change));
      expect(set.hosts[0]?.sent.at(-1)).toEqual({
        change,
        id: 1,
        type: "set_shell_permission",
      });
      set.hosts[0]?.answer({ id: 1, type: "stored" });
      await set.asked;
    });

    it("lists the monitors", async () => {
      const { asked, hosts } = await started((host) => host.monitors());
      const monitors = [
        { hdr: "unsupported" as const, mode: [3840, 2160], names: ["drm-1"] },
      ];
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 1, type: "monitors" });
      hosts[0]?.answer({ id: 1, monitors, type: "monitors" });
      expect(await asked).toEqual(monitors);
    });

    it("lists the shell's and apps' keys", async () => {
      const { asked, hosts } = await started((host) => host.deskKeys());
      const keys = {
        apps: [{ app: "Zoom", chord: "Ctrl+Alt+m", description: "Mute" }],
        shell: [
          {
            action: "send-shell lock",
            chord: "Meta+l",
            description: "Lock the desktop.",
            mode: "default",
          },
        ],
      };
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 1, type: "desk_keys" });
      hosts[0]?.answer({ id: 1, ...keys, type: "desk_keys" });
      expect(await asked).toEqual(keys);
    });

    it("lists, stops and forgets agents", async () => {
      const { asked, host, hosts } = await started((host) => host.agents());
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 1, type: "agents" });
      hosts[0]?.answer({
        agents: {
          connected: [
            { agent: "Claude Code", reach: { type: "desk" }, session: 4 },
          ],
          remembered: [{ agent: "Codex", last_used_ms: 9 }],
        },
        id: 1,
        type: "agents",
      });
      expect(await asked).toEqual({
        connected: [
          { agent: "Claude Code", reach: { type: "desk" }, session: 4 },
        ],
        remembered: [{ agent: "Codex", lastUsedMs: 9 }],
      });

      const stopped = host.stopAgent(4);
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        session: 4,
        type: "stop_agent",
      });
      hosts[0]?.answer({ id: 2, type: "done" });
      await stopped;

      const forgot = host.forgetAgent("Codex");
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        agent: "Codex",
        id: 3,
        type: "forget_agent",
      });
      hosts[0]?.answer({ id: 3, type: "done" });
      await forgot;
    });

    it("lists the installed themes", async () => {
      const { asked, hosts } = await started((host) => host.themes());
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 1, type: "themes" });
      const themes = {
        cursors: [],
        icons: [{ name: "Papirus-Dark", title: "Papirus Dark" }],
      };
      hosts[0]?.answer({ ...themes, id: 1, type: "themes" });
      expect(await asked).toEqual(themes);
    });

    it("reads the assistant's sign-in and keys, and changes both", async () => {
      const { asked, host, hosts } = await started((host) => host.assistant());
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 1, type: "assistant" });
      const account = { email: "you@example.com", kind: "signed-in" } as const;
      hosts[0]?.answer({
        account,
        id: 1,
        keys: ["claude"],
        type: "assistant",
      });
      expect(await asked).toEqual({ account, keys: ["claude"] });

      const signedOut = host.signOutAssistant();
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        type: "sign_out_assistant",
      });
      hosts[0]?.answer({ id: 2, type: "done" });
      await signedOut;

      const added = host.setAssistantKey("gemini", "a key");
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 3,
        key: "a key",
        provider: "gemini",
        type: "set_assistant_key",
      });
      hosts[0]?.answer({ id: 3, type: "done" });
      await added;
    });

    it("says the assistant isn't installed", async () => {
      const { asked, hosts } = await started((host) => host.assistant());
      hosts[0]?.answer({ account: null, id: 1, keys: [], type: "assistant" });
      expect(await asked).toBeUndefined();
    });

    it("lists media devices and prefers one", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.mediaDevices(),
      );
      const devices = {
        cameras: [{ id: "/dev/video2", name: "USB Camera" }],
        microphones: [],
      };
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 1,
        type: "media_devices",
      });
      hosts[0]?.answer({ ...devices, id: 1, type: "media_devices" });
      expect(await asked).toEqual(devices);

      const stored = host.setMediaDevice("camera", "/dev/video2");
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        device: "/dev/video2",
        id: 2,
        kind: "camera",
        type: "set_media_device",
      });
      hosts[0]?.answer({ id: 2, type: "stored" });
      await stored;
    });

    it("lists site data and clears a host's", async () => {
      const { asked, host, hosts } = await started((host) => host.siteData());
      const sites = [{ bytes: 2048, cookies: 1, host: "a.example" }];
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 1, type: "site_data" });
      hosts[0]?.answer({ id: 1, sites, type: "site_data" });
      expect(await asked).toEqual(sites);

      const cleared = host.clearSiteData("a.example");
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        host: "a.example",
        id: 2,
        type: "clear_site_data",
      });
      hosts[0]?.answer({ id: 2, type: "cleared" });
      await cleared;
    });

    it("lists, sets and resets Chromium's flags, and restarts the engine", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.engineFlags(),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 1, type: "engine_flags" });
      const flag = {
        chosen: 1,
        description: "Scrollbars that take no room.",
        id: "overlay-scrollbars",
        name: "Overlay Scrollbars",
        on: false,
        options: ["Default", "Enabled", "Disabled"],
        running: 0,
      };
      hosts[0]?.answer({
        flags: [flag],
        id: 1,
        left_out: false,
        type: "engine_flags",
      });
      expect(await asked).toEqual({
        flags: [
          {
            ...flag,
            running_text: undefined,
            text: undefined,
            unavailable: undefined,
          },
        ],
        left_out: false,
      });
      const set = host.setEngineFlag({ flag: "overlay-scrollbars", option: 2 });
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        flag: "overlay-scrollbars",
        id: 2,
        option: 2,
        type: "set_engine_flag",
      });
      hosts[0]?.answer({ id: 2, type: "stored" });
      await set;
      const reset = host.resetEngineFlags();
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 3,
        type: "reset_engine_flags",
      });
      hosts[0]?.answer({ id: 3, type: "stored" });
      await reset;
      const restarted = host.restartEngine();
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({ id: 4, type: "restart_engine" });
      hosts[0]?.answer({ id: 4, type: "done" });
      await restarted;
    });

    it("loads and uninstalls extensions, and lists the config's", async () => {
      const id = "b".repeat(32);
      const { asked, host, hosts } = await started((host) =>
        host.loadUnpacked("~/src/my-extension"),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        directory: "~/src/my-extension",
        id: 1,
        type: "load_unpacked",
      });
      hosts[0]?.answer({ extension: id, id: 1, type: "loaded_unpacked" });
      expect(await asked).toBe(id);

      const uninstalled = host.uninstallExtension(id);
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        extension: id,
        id: 2,
        type: "uninstall_extension",
      });
      hosts[0]?.answer({ id: 2, type: "uninstalled" });
      await uninstalled;

      const listed = host.configExtensions();
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 3,
        type: "config_extensions",
      });
      hosts[0]?.answer({ id: 3, ids: [id], type: "config_extensions" });
      expect(await listed).toEqual([id]);
    });

    it("lists the installed extensions, with or without options pages", async () => {
      const { asked, hosts } = await started((host) => host.extensions());
      expect(hosts[0]?.sent).toEqual([{ id: 1, type: "extensions" }]);
      const extension = {
        commands: [
          {
            blocked: { holder: "the desktop", keys: "Ctrl+F" },
            description: "Turn on for this site",
            keys: "",
            name: "toggle",
          },
        ],
        description: "An efficient content blocker.",
        enabled: true,
        id: "a".repeat(32),
        name: "uBlock Origin Lite",
        settings: { file_access: false, site_access: ["github.com"] },
        version: "2025.1",
      };
      hosts[0]?.answer({
        extensions: [
          {
            ...extension,
            icon: "data:image/png;base64,iVBORw==",
            options_url: "chrome-extension://a/options.html",
          },
          { ...extension, icon: null, options_url: null },
          extension,
        ],
        id: 1,
        type: "extensions",
      });
      expect(await asked).toEqual([
        {
          ...extension,
          icon: "data:image/png;base64,iVBORw==",
          optionsUrl: "chrome-extension://a/options.html",
        },
        { ...extension, icon: undefined, optionsUrl: undefined },
        { ...extension, icon: undefined, optionsUrl: undefined },
      ]);
    });

    it("switches an extension and opens a URL", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.setExtensionEnabled("a".repeat(32), false),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        enabled: false,
        extension: "a".repeat(32),
        id: 1,
        type: "set_extension_enabled",
      });
      hosts[0]?.answer({ id: 1, type: "stored" });
      await asked;

      const opened = host.openUrl("chrome-extension://a/options.html");
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        type: "open_url",
        url: "chrome-extension://a/options.html",
      });
      hosts[0]?.answer({ id: 2, type: "opened" });
      await opened;
    });

    it("changes an extension's settings", async () => {
      const { asked, hosts } = await started((host) =>
        host.configureExtension("a".repeat(32), { site_access: "on_click" }),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        extension: "a".repeat(32),
        id: 1,
        settings: { site_access: "on_click" },
        type: "configure_extension",
      });
      hosts[0]?.answer({ id: 1, type: "stored" });
      await asked;
    });

    it("asks the desktop's picker for a folder", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.chooseFolder(),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 1,
        type: "choose_folder",
      });
      hosts[0]?.answer({ id: 1, path: "/home/me/src/x", type: "folder" });
      expect(await asked).toBe("/home/me/src/x");

      const canceled = host.chooseFolder();
      await settled();
      hosts[0]?.answer({ id: 2, path: null, type: "folder" });
      expect(await canceled).toBeUndefined();
    });

    it("reads and switches detailed logging", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.detailedLogging(),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 1,
        type: "detailed_logging",
      });
      hosts[0]?.answer({ id: 1, on: false, type: "detailed_logging" });
      expect(await asked).toBe(false);

      const switched = host.setDetailedLogging(true);
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        on: true,
        type: "set_detailed_logging",
      });
      hosts[0]?.answer({ id: 2, on: true, type: "detailed_logging" });
      expect(await switched).toBe(true);
    });

    it("tries a shell, goes back, and reads which runs", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.tryShell("harbor-shell", "2.4.0"),
      );
      const trial = { shell: "Harbor", type: "shell_trial" };
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 1,
        package: "harbor-shell",
        type: "try_shell",
        version: "2.4.0",
      });
      hosts[0]?.answer({
        ...trial,
        back_to: "Manganese",
        id: 1,
        state: "trying",
      });
      expect(await asked).toEqual({
        backTo: "Manganese",
        shell: "Harbor",
        state: "trying",
      });

      for (const [index, [ask, type]] of (
        [
          [host.leaveShell, "leave_shell"],
          [host.shellTrial, "shell_trial"],
          [host.useManganese, "use_manganese"],
        ] as const
      ).entries()) {
        const next = ask();
        await settled();
        const id = index + 2;
        expect(hosts[0]?.sent.at(-1)).toEqual({ id, type });
        hosts[0]?.answer({ ...trial, id, state: "configured" });
        expect(await next).toEqual({
          backTo: undefined,
          shell: "Harbor",
          state: "configured",
        });
      }
    });

    it("lists, tries and opens the desktops the assistant wrote", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.madeDesktops(),
      );
      hosts[0]?.answer({
        desktops: [{ name: "harbor", picture: null }],
        id: 1,
        type: "made_desktops",
      });
      expect(await asked).toEqual([{ name: "harbor", picture: undefined }]);

      const trying = host.tryMadeDesktop("harbor");
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        name: "harbor",
        type: "try_made_desktop",
      });
      hosts[0]?.answer({
        id: 2,
        shell: "Harbor",
        state: "trying",
        type: "shell_trial",
      });
      expect((await trying).state).toBe("trying");

      const opened = host.openMadeDesktop("harbor");
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 3,
        name: "harbor",
        type: "open_made_desktop",
      });
      hosts[0]?.answer({ id: 3, type: "opened" });
      await opened;
    });

    it("saves the logs and opens Downloads", async () => {
      const { asked, host, hosts } = await started((host) =>
        host.exportLogs(false),
      );
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 1,
        redact: false,
        type: "export_logs",
      });
      hosts[0]?.answer({
        id: 1,
        path: "/home/me/Downloads/domicile-logs.txt",
        type: "exported_logs",
        unhidden: "web addresses and window titles are not hidden",
      });
      expect(await asked).toEqual({
        path: "/home/me/Downloads/domicile-logs.txt",
        unhidden: "web addresses and window titles are not hidden",
      });

      const opened = host.openDownloads();
      await settled();
      expect(hosts[0]?.sent.at(-1)).toEqual({
        id: 2,
        type: "open_downloads",
      });
      hosts[0]?.answer({ id: 2, type: "opened" });
      await opened;
    });

    it("tells listeners a file changed on disk", async () => {
      const { asked, hosts } = await started(
        (host) =>
          new Promise<void>((resolve) => {
            host.onChange(resolve);
          }),
      );
      hosts[0]?.answer({ type: "changed" });
      await asked;
    });
  });
});
