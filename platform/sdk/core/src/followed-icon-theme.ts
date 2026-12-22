// The config's icon theme, followed once per desktop and shared by everything
// that draws icons by name.

import type { Option, Result } from "@cprussin/option-result";
import type { Domicile } from "./desktop/desktop";
import type { Session } from "./desktop/session";
import { watchAcrossLocks } from "./desktop/session";
import type { IconThemeDesktop } from "./icon-theme";
import { watchIconTheme } from "./icon-theme";

import { perDesktop } from "./per-desktop";
import type { SystemError } from "./system";
import { SystemErrorKind } from "./system";

/** The icon theme as last read, or `undefined` for `hicolor` only. */
export type IconTheme = () => Promise<string | undefined>;

/** {@link followIconTheme} for `domicile`, started on first use. */
export const sharedIconTheme: (domicile: Domicile) => IconTheme = perDesktop(
  (domicile) => followIconTheme(domicile),
);

/**
 * Follows the icon theme from now on. Answers once the first read settles.
 *
 * A theme that cannot be read is logged and answered as `hicolor`: missing
 * icons are cosmetic, and a launcher or menu should still open. One refused
 * because the desktop is locked is read again on unlock, and a first read waits
 * for that.
 */
export const followIconTheme = (
  host: IconThemeDesktop & {
    readonly session: Pick<Session, "locked" | "on">;
  },
  watch: typeof watchIconTheme = watchIconTheme,
): IconTheme => {
  const first = Promise.withResolvers<string | undefined>();
  const state = { latest: first.promise };
  const settle = (theme: string | undefined) => {
    first.resolve(theme);
    state.latest = Promise.resolve(theme);
  };
  watchAcrossLocks<Result<Option<string>, SystemError>>(host, (onRead) =>
    watch(host, onRead),
  )((read) => {
    read.match({
      Err: (error) => {
        if (error.kind !== SystemErrorKind.Locked) {
          // biome-ignore lint/suspicious/noConsole: icons fall back to hicolor; say why
          console.error(
            "Could not read the icon theme; drawing hicolor icons",
            error,
          );
          settle(undefined);
        }
      },
      Ok: (found) => {
        settle(found.match({ None: () => undefined, Some: (name) => name }));
      },
    });
  });
  return () => state.latest;
};
