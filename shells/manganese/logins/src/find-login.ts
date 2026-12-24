import type {
  ClientWindow,
  ShellWindow,
} from "@domicile-desktop/manganese-window-management/window";
import {
  browserIdOf,
  WindowKind,
} from "@domicile-desktop/manganese-window-management/window";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type {
  WebViewLogin,
  WebViewLoginForm,
} from "@domicile-desktop/sdk/webview-element";

import { loginAddress } from "./login-address";

/** The part of the desktop that reads and fills a native app's login. */
export type LoginDesktop = {
  windows: Pick<Domicile["windows"], "fillLogin" | "list" | "loginForm">;
};

/** The login form a window shows. */
export type FoundLogin = {
  /** The address a password manager matches its logins by. */
  url: string;
  /** The site the form is from, or `undefined` for one of the app's own. */
  site: string | undefined;
  username: boolean;
  password: boolean;
  /** Types what `login` says in it. Resolves whether it could. */
  fill: (login: WebViewLogin) => Promise<boolean>;
};

const log = logger("logins");

/**
 * The app id `window`'s logins are kept by, or `""` for none. A sandboxed
 * client goes by the id its sandbox gives it, since its own may name any app.
 */
export const loginAppId = (
  { windows }: { windows: Pick<Domicile["windows"], "list"> },
  { appId, desktopId }: ClientWindow,
): string => {
  const client = windows.list.find((listed) => listed.appId === appId);
  return client?.sandboxed === true ? (client.sandboxAppId ?? "") : desktopId;
};

/**
 * The login form app window `window` shows, or `undefined` for none, or for
 * one with no address that is only its own.
 */
export const findLogin = (
  domicile: LoginDesktop,
  window: ShellWindow,
): Promise<FoundLogin | undefined> => {
  switch (window.kind) {
    case WindowKind.App:
      return inClient(
        domicile,
        window.appId,
        loginAddress(loginAppId(domicile, window)),
      );
    case WindowKind.Browser:
      return inPage(viewOf(browserIdOf(window.id)), loginAddress(window.appId));
  }
};

/** The form Wayland client `appId` shows, over the accessibility bus. */
const inClient = async (
  { windows }: LoginDesktop,
  appId: string,
  url: string | undefined,
): Promise<FoundLogin | undefined> => {
  const form = (await windows.loginForm(appId)).match({
    Err: (error) => {
      log.warn("could not read a window's login form:", error.message);
      return undefined;
    },
    Ok: (found) =>
      found.match({ None: () => undefined, Some: (fields) => fields }),
  });
  if (form === undefined || url === undefined) {
    return undefined;
  } else {
    return {
      fill: async (login) => {
        const { password, username } = saidBy(login);
        return (
          await windows.fillLogin(appId, {
            ...(form.password !== undefined &&
              password !== undefined && {
                password: { field: form.password, value: password },
              }),
            ...(form.username !== undefined &&
              username !== undefined && {
                username: { field: form.username, value: username },
              }),
          })
        ).match({
          Err: (error) => {
            log.warn("could not fill a window's login:", error.message);
            return false;
          },
          Ok: () => true,
        });
      },
      password: form.password !== undefined,
      site: undefined,
      url,
      username: form.username !== undefined,
    };
  }
};

/**
 * The form the page in `view` shows, at `ownUrl` unless a site served it. It
 * is filled only while the page is still that site's, since the page may go to
 * another one while the login is asked for.
 */
const inPage = async (
  view: HTMLWebViewElement,
  ownUrl: string | undefined,
): Promise<FoundLogin | undefined> => {
  const form = await view.loginForm();
  const pageUrl = isFromASite(view.url) ? undefined : ownUrl;
  const url = form === null || form.url === "" ? pageUrl : form.url;
  return form === null || url === undefined
    ? undefined
    : {
        fill: async (login) => {
          const now = await view.loginForm();
          return now !== null && siteOf(now) === siteOf(form)
            ? view.fillLogin(saidBy(login))
            : false;
        },
        password: form.password,
        site: form.url === "" ? undefined : new URL(form.url).hostname,
        url,
        username: form.username,
      };
};

/** The origin that served `form`, or `undefined` for a page of the app's own. */
const siteOf = ({ url }: WebViewLoginForm): string | undefined =>
  url === "" ? undefined : new URL(url).origin;

/**
 * Whether a site serves the page at `url`, so a form in it with no address is
 * not the app's own. An app may serve its own pages from this machine.
 */
const isFromASite = (url: string): boolean => {
  const { hostname, protocol } = new URL(url);
  return (
    ["http:", "https:"].includes(protocol) &&
    !["127.0.0.1", "[::1]", "localhost"].includes(hostname)
  );
};

/**
 * The view with the keyboard, since an app may lay views of its own over its
 * page, else browser window `id`'s page.
 */
const viewOf = (id: string | undefined): HTMLWebViewElement => {
  const active = document.activeElement;
  const view =
    active?.matches("webview[window]") === true
      ? active
      : document.querySelector(`webview[window="${CSS.escape(String(id))}"]`);
  if (view === null) {
    throw new Error(`browser window ${String(id)} is focused with no view`);
  } else {
    return view as HTMLWebViewElement;
  }
};

/** `login` without what was left empty, so filling it clears nothing. */
const saidBy = ({ password, username }: WebViewLogin): WebViewLogin => ({
  ...(password !== undefined && password !== "" && { password }),
  ...(username !== undefined && username !== "" && { username }),
});
