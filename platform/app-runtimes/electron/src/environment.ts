// The environment variables the host reads, parsed once at its entry point.

import { z } from "zod";

const schema = z.object({
  /** The session bus, where the desktop serves its portals. */
  DBUS_SESSION_BUS_ADDRESS: z.string().optional(),
  /** The system bus, where logind is, when it isn't D-Bus's usual one. */
  DBUS_SYSTEM_BUS_ADDRESS: z.string().optional(),
  /**
   * What tells an app that is one script from others, as it has no name of its
   * own: its storage goes by it.
   */
  DOMICILE_ELECTRON_SCRIPT_APP: z.string().optional(),
  /** The engine's Electron socket, which the desktop names to its apps. */
  DOMICILE_ELECTRON_SOCK: z.string().optional(),
  /**
   * Set when a generic Electron would run the app, as `electron <folder>`:
   * `app.isPackaged` is false then, and `process.argv` has the folder.
   */
  DOMICILE_ELECTRON_UNPACKAGED: z.string().optional(),
  /** systemd's `<device>:<inode>` of the journal stream stderr may be. */
  JOURNAL_STREAM: z.string().optional(),
  /** The compositor's socket, where `shell.beep` rings the bell. */
  WAYLAND_DISPLAY: z.string().optional(),
  XDG_CACHE_HOME: z.string().optional(),
  XDG_CONFIG_HOME: z.string().optional(),
  /** The desktop, by which Chromium picks where safeStorage keeps its key. */
  XDG_CURRENT_DESKTOP: z.string().optional(),
  /** Where the home trash is, for `shell.trashItem`. */
  XDG_DATA_HOME: z.string().optional(),
  /** Where the compositor's socket is. */
  XDG_RUNTIME_DIR: z.string().optional(),
});

export type Environment = z.infer<typeof schema>;

/** The variables above from the host's own environment, each by name. */
const processEnvironment = () => {
  const {
    DBUS_SESSION_BUS_ADDRESS,
    DBUS_SYSTEM_BUS_ADDRESS,
    DOMICILE_ELECTRON_SCRIPT_APP,
    DOMICILE_ELECTRON_SOCK,
    DOMICILE_ELECTRON_UNPACKAGED,
    JOURNAL_STREAM,
    WAYLAND_DISPLAY,
    XDG_CACHE_HOME,
    XDG_CONFIG_HOME,
    XDG_CURRENT_DESKTOP,
    XDG_DATA_HOME,
    XDG_RUNTIME_DIR,
    // biome-ignore lint/style/noProcessEnv: the one place the host reads its environment
  } = process.env;
  return {
    DBUS_SESSION_BUS_ADDRESS,
    DBUS_SYSTEM_BUS_ADDRESS,
    DOMICILE_ELECTRON_SCRIPT_APP,
    DOMICILE_ELECTRON_SOCK,
    DOMICILE_ELECTRON_UNPACKAGED,
    JOURNAL_STREAM,
    WAYLAND_DISPLAY,
    XDG_CACHE_HOME,
    XDG_CONFIG_HOME,
    XDG_CURRENT_DESKTOP,
    XDG_DATA_HOME,
    XDG_RUNTIME_DIR,
  };
};

/** The variables `Environment` names from `source`; throws for one that isn't a string. */
export const readEnvironment = (
  source: Readonly<Record<string, string | undefined>> = processEnvironment(),
): Environment => schema.parse(source);
