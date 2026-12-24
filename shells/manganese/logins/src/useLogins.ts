import type { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import { WindowKind } from "@domicile-desktop/manganese-window-management/window";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type { WebViewLogin } from "@domicile-desktop/sdk/webview-element";
import type { ToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { createToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { appIdName } from "@domicile-desktop/system-apps/app-id-name";
import type { AppsDesktop } from "@domicile-desktop/system-apps/apps-desktop";
import { describeApps } from "@domicile-desktop/system-apps/describe-apps";
import { useCallback, useRef, useState } from "react";

import type { FoundLogin } from "./find-login";
import { findLogin, loginAppId } from "./find-login";
import type { PasswordManager } from "./password-manager";
import { passwordManagersOf } from "./password-manager";

/** The app a login is for, as the panel shows it. */
export type LoginApp = { name: string; icon: string | undefined };

/** How a login is asked for. */
export enum AskStage {
  /** Unseen, while the password manager may fill its one match. */
  Quiet,
  /** In a panel, for the user to choose or type. */
  Panel,
}

/** A login being asked for, for the window `window`. */
type AskedFor = { app: LoginApp; login: FoundLogin; window: string };

export const Asking = {
  Panel: ({ app, login, window }: AskedFor) => ({
    app,
    login,
    stage: AskStage.Panel as const,
    window,
  }),
  Quiet: ({ app, login, window }: AskedFor, manager: PasswordManager) => ({
    app,
    login,
    manager,
    stage: AskStage.Quiet as const,
    window,
  }),
};

export type Asking = ReturnType<(typeof Asking)[keyof typeof Asking]>;

export type LoginsDesktop = AppsDesktop &
  Pick<Domicile, "extensions" | "windows">;

export type Logins = {
  /** The login being asked for, if any. */
  asking: Asking | undefined;
  cancel: () => void;
  /** Fills the app's login with what the ask answered. */
  fill: (login: WebViewLogin) => void;
  /** The password manager can't choose alone: ask in the panel. */
  leaveToUser: () => void;
  /** Says what became of each. */
  notices: ToastManager;
  /**
   * Fills the active window's login from `manager`, or else the first there is.
   * Calls off the one being asked for or looked for, if any.
   */
  toggle: (manager?: PasswordManager) => void;
};

/** How long a notice stays, in milliseconds. */
const NOTICE_MS = 5000;

const log = logger("logins");

/**
 * Fills the login of `active`, the window with the keyboard, from the user's
 * password manager. Calls an ask off when another window becomes active or
 * the desktop locks. See docs/LOGINS.md.
 */
export const useLogins = (
  domicile: LoginsDesktop,
  { active, locked }: { active: ShellWindow | undefined; locked: boolean },
): Logins => {
  const [notices] = useState(createToastManager);
  const [asking, setAsking] = useState<Asking | undefined>();
  // The window whose form is being looked for. A new object each time, so an
  // answer knows whether it is still wanted.
  const looking = useRef<{ window: string } | undefined>(undefined);
  if (asking !== undefined && (locked || asking.window !== active?.id)) {
    setAsking(undefined);
  }

  const cancel = useCallback(() => {
    setAsking(undefined);
  }, []);

  const leaveToUser = useCallback(() => {
    setAsking((asked) =>
      asked === undefined ? undefined : Asking.Panel(asked),
    );
  }, []);

  const fill = useCallback(
    (login: WebViewLogin) => {
      if (asking !== undefined) {
        // First, so the app has the keyboard back when its form is filled.
        setAsking(undefined);
        asking.login
          .fill(login)
          .then((filled) => {
            notify(notices, filled ? FILLED : NOT_FILLED);
          })
          .catch((error: unknown) => {
            log.error("could not fill a login:", error);
            notify(notices, NOT_FILLED);
          });
      }
    },
    [asking, notices],
  );

  const toggle = useCallback(
    (pressed?: PasswordManager) => {
      if (asking !== undefined) {
        setAsking(undefined);
      } else if (
        active !== undefined &&
        looking.current?.window === active.id
      ) {
        looking.current = undefined;
      } else if (active !== undefined && !locked) {
        const manager =
          pressed ?? passwordManagersOf(domicile.extensions.commands).at(0);
        if (active.kind === WindowKind.Browser && !active.isApp) {
          if (manager === undefined) {
            notify(notices, NO_MANAGER);
          } else {
            domicile.extensions.runCommand(manager.id, manager.command);
          }
        } else {
          const look = { window: active.id };
          looking.current = look;
          askFor(domicile, active, manager)
            .then(({ app, asked }) => {
              if (looking.current === look) {
                looking.current = undefined;
                if (asked === undefined) {
                  notify(notices, noForm(app.name));
                } else {
                  setAsking(asked);
                }
              }
            })
            .catch((error: unknown) => {
              log.error("could not look for a login form:", error);
              if (looking.current === look) {
                looking.current = undefined;
                notify(notices, noForm(active.title));
              }
            });
        }
      }
    },
    [active, asking, domicile, locked, notices],
  );

  return { asking, cancel, fill, leaveToUser, notices, toggle };
};

/** The app in `window`, and how to ask for the login it shows, if any. */
const askFor = async (
  domicile: LoginsDesktop,
  window: ShellWindow,
  manager: PasswordManager | undefined,
): Promise<{ app: LoginApp; asked: Asking | undefined }> => {
  const [app, login] = await Promise.all([
    appIn(domicile, window),
    findLogin(domicile, window),
  ]);
  if (login === undefined) {
    return { app, asked: undefined };
  } else {
    const askedFor = { app, login, window: window.id };
    return {
      app,
      asked:
        manager?.counts === true
          ? Asking.Quiet(askedFor, manager)
          : Asking.Panel(askedFor),
    };
  }
};

/** The app in `window`, by its desktop entry, else its id or its title. */
const appIn = async (
  domicile: LoginsDesktop,
  window: ShellWindow,
): Promise<LoginApp> => {
  const id =
    window.kind === WindowKind.App
      ? loginAppId(domicile, window)
      : window.appId;
  if (id === "") {
    return { icon: undefined, name: window.title };
  } else {
    const described = (await describeApps(domicile, [id])).match({
      Err: (error) => {
        log.warn("could not name an app:", error.message);
        return undefined;
      },
      Ok: ([app]) => app,
    });
    return {
      icon: described?.icon,
      name: described?.name ?? appIdName(id),
    };
  }
};

type Notice = { title: string; description: string };

const FILLED: Notice = {
  description: "Check it, then sign in.",
  title: "Login filled in",
};

const NOT_FILLED: Notice = {
  description: "The form may have changed. Try again.",
  title: "Couldn’t fill the login",
};

const NO_MANAGER: Notice = {
  description: "Add one, such as Bitwarden, to a browser window.",
  title: "No password manager",
};

const noForm = (name: string): Notice => ({
  description: `${name} doesn’t share its form with the desktop.`,
  title: "No login fields here",
});

const notify = (notices: ToastManager, notice: Notice): void => {
  notices.add({ ...notice, timeout: NOTICE_MS });
};
