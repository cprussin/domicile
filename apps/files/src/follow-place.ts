// Loading a place, and again whenever it changes.

type Options<Held> = {
  /**
   * The folders it is known to be in. They are watched from the start, as
   * those a load names are only once it is over.
   */
  folders: readonly string[];
  load: () => Promise<Held>;
  onLoaded: (held: Held) => void;
  onFailure: (error: unknown) => void;
  /** Resolves when the next load may start, so a busy folder can't flood. */
  pause: () => Promise<void>;
  /** Calls `changed` on each change in the folder at `path`, until stopped. */
  watch: (path: string, changed: () => void) => () => void;
};

/** A place while it is shown. */
type Following = {
  loading: boolean;
  /** Whether it changed during the running load. */
  stale: boolean;
  stopped: boolean;
  watches: Map<string, () => void>;
};

/**
 * Loads now, and after each change in the folders the load names. Changes
 * during a load make one more after it. Returns what stops it.
 */
export const followPlace = <Held extends { folders: readonly string[] }>({
  folders,
  load,
  onFailure,
  onLoaded,
  pause,
  watch,
}: Options<Held>): (() => void) => {
  const following: Following = {
    loading: false,
    stale: false,
    stopped: false,
    watches: new Map(),
  };
  const watchOnly = (folders: readonly string[]) => {
    for (const [path, stop] of following.watches) {
      if (!folders.includes(path)) {
        stop();
        following.watches.delete(path);
      }
    }
    for (const path of folders) {
      if (!following.watches.has(path)) {
        following.watches.set(path, watch(path, reload));
      }
    }
  };
  const once = async () => {
    try {
      const held = await load();
      if (!following.stopped) {
        watchOnly(held.folders);
        onLoaded(held);
      }
    } catch (error) {
      if (!following.stopped) {
        onFailure(error);
      }
    }
    await pause();
    following.loading = false;
    if (following.stale) {
      reload();
    }
  };
  const reload = () => {
    if (following.loading) {
      following.stale = true;
    } else if (!following.stopped) {
      following.loading = true;
      following.stale = false;
      once().catch((error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: a bug here stops the updates; say so
        console.error("a place stopped updating", error);
      });
    }
  };
  watchOnly(folders);
  reload();
  return () => {
    following.stopped = true;
    watchOnly([]);
  };
};
