import type { Result } from "@cprussin/option-result";
import type {
  MenuEntry,
  WatchedMenu,
  watchMenu,
} from "@domicile-desktop/sdk/dbusmenu";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { useEffect, useState } from "react";

const log = logger("tray");

/** An open tray menu: what it holds, and the requests it takes. */
export type OpenTrayMenu = {
  menu: Result<readonly MenuEntry[], SystemError>;
  click: (id: number) => void;
  /** Call before showing the submenu under `id`. */
  aboutToShow: (id: number) => void;
};

/**
 * The `com.canonical.dbusmenu` menu at `path` on `bus`, watched while `open`.
 * `undefined` while closed and until the first read.
 *
 * Opening tells the application, with `AboutToShow`, so it can fill the menu
 * first. A refused request is logged. `onUnserved` hears that the first read
 * found no menu there, as at the path Steam names under Wine.
 */
export const useTrayMenu = (
  domicile: Domicile,
  bus: string,
  path: string | undefined,
  open: boolean,
  onUnserved: () => void,
  watch: typeof watchMenu,
): OpenTrayMenu | undefined => {
  const [menu, setMenu] = useState<
    Result<readonly MenuEntry[], SystemError> | undefined
  >(undefined);
  const [requests, setRequests] = useState<WatchedMenu | undefined>(undefined);

  useEffect(() => {
    if (open && path !== undefined) {
      let served = false;
      const watched = watch(domicile, { bus, path }, (read) => {
        if (!served && isUnserved(read)) {
          onUnserved();
        } else {
          served = true;
          setMenu(read);
        }
      });
      setRequests(watched);
      sent(watched.aboutToShow(0));
      return () => {
        watched.stop();
        setMenu(undefined);
        setRequests(undefined);
      };
    } else {
      return undefined;
    }
  }, [bus, domicile, onUnserved, open, path, watch]);

  return menu === undefined || requests === undefined
    ? undefined
    : {
        aboutToShow: (id) => {
          sent(requests.aboutToShow(id));
        },
        click: (id) => {
          sent(requests.click(id));
        },
        menu,
      };
};

/** The errors of a call to an object that serves no menu. */
const UNSERVED: readonly string[] = [
  "org.freedesktop.DBus.Error.UnknownInterface",
  "org.freedesktop.DBus.Error.UnknownMethod",
  "org.freedesktop.DBus.Error.UnknownObject",
];

const isUnserved = (read: Result<readonly MenuEntry[], SystemError>): boolean =>
  read.match({
    Err: (error) =>
      error.kind === SystemErrorKind.Dbus &&
      UNSERVED.some((name) => error.message.startsWith(name)),
    Ok: () => false,
  });

/** Logs `request`'s failure: the menu has nothing to show for one. */
const sent = (request: Promise<Result<string, SystemError>>): void => {
  request.then(
    (result) => {
      result.match({
        Err: (error) => {
          log.error("A tray menu refused a request", error);
        },
        Ok: () => {
          /* done */
        },
      });
    },
    (error: unknown) => {
      log.error("Failed to send a tray menu request", error);
    },
  );
};
