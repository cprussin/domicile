import { afterEach, describe, expect, it } from "bun:test";
import { Err, None, Ok, Some } from "@cprussin/option-result";
import { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import { fakeWindow } from "@domicile-desktop/sdk/fake-desktop";
import type { FilledLogin } from "@domicile-desktop/sdk/login-form";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import type {
  WebViewLogin,
  WebViewLoginForm,
} from "@domicile-desktop/sdk/webview-element";

import type { LoginDesktop } from "./find-login";
import { findLogin } from "./find-login";

type Windows = LoginDesktop["windows"];

const BROKEN = { kind: SystemErrorKind.Dbus, message: "no bus" } as const;

const desktop = (windows: Partial<Windows>): LoginDesktop => ({
  windows: {
    fillLogin: () => Promise.resolve(Ok("set" as const)),
    list: [],
    loginForm: () => Promise.resolve(Ok(None())),
    ...windows,
  },
});

const geary = {
  ...ShellWindow.App("7", "Geary"),
  desktopId: "org.gnome.Geary",
};

/** An app window of `appId`, as Electron's are. */
const electron = (appId: string) =>
  ShellWindow.Browser(
    "4",
    "file:///app",
    "Chat",
    undefined,
    false,
    true,
    appId,
  );

/** Browser window `id`'s view, showing `form`, and what was typed in it. */
const viewShowing = (id: string, form: WebViewLoginForm | null) => {
  const typed: WebViewLogin[] = [];
  const view = document.createElement("webview");
  view.setAttribute("window", id);
  view.tabIndex = 0;
  Object.assign(view, {
    fillLogin: (login: WebViewLogin) => {
      typed.push(login);
      return Promise.resolve(true);
    },
    loginForm: () => Promise.resolve(form),
    url: "file:///app/index.html",
  });
  document.body.append(view);
  return { typed, view };
};

afterEach(() => {
  document.body.replaceChildren();
});

describe(findLogin, () => {
  describe("in a GTK or Qt app", () => {
    it("types each part in the field the desktop named", async () => {
      const typed: [string, FilledLogin][] = [];
      const found = await findLogin(
        desktop({
          fillLogin: (appId, login) => {
            typed.push([appId, login]);
            return Promise.resolve(Ok("set" as const));
          },
          loginForm: () =>
            Promise.resolve(Ok(Some({ password: "p", username: "u" }))),
        }),
        geary,
      );

      expect(found).toMatchObject({
        password: true,
        site: undefined,
        url: "https://org-gnome-geary.domicile-app/",
        username: true,
      });
      expect(await found?.fill({ password: "pw", username: "alex" })).toBe(
        true,
      );
      expect(typed).toEqual([
        [
          "7",
          {
            password: { field: "p", value: "pw" },
            username: { field: "u", value: "alex" },
          },
        ],
      ]);
    });

    it("leaves alone a field the login says nothing for", async () => {
      const typed: FilledLogin[] = [];
      const found = await findLogin(
        desktop({
          fillLogin: (_, login) => {
            typed.push(login);
            return Promise.resolve(Ok("set" as const));
          },
          loginForm: () =>
            Promise.resolve(Ok(Some({ password: "p", username: "u" }))),
        }),
        geary,
      );

      await found?.fill({ password: "pw", username: "" });

      expect(typed).toEqual([{ password: { field: "p", value: "pw" } }]);
    });

    it("says so when the fields went", async () => {
      const found = await findLogin(
        desktop({
          fillLogin: () => Promise.resolve(Err(BROKEN)),
          loginForm: () =>
            Promise.resolve(Ok(Some({ password: "p", username: undefined }))),
        }),
        geary,
      );

      expect(found?.username).toBe(false);
      expect(await found?.fill({ password: "pw" })).toBe(false);
    });

    it("finds none in a window that shows none, or can't say", async () => {
      expect(await findLogin(desktop({}), geary)).toBeUndefined();
      expect(
        await findLogin(
          desktop({ loginForm: () => Promise.resolve(Err(BROKEN)) }),
          geary,
        ),
      ).toBeUndefined();
    });

    it("finds none for an app with no id, whose address any app could share", async () => {
      expect(
        await findLogin(
          desktop({
            loginForm: () =>
              Promise.resolve(Ok(Some({ password: "p", username: "u" }))),
          }),
          ShellWindow.App("8", "Unnamed"),
        ),
      ).toBeUndefined();
    });
  });

  describe("in a sandboxed app", () => {
    const asked = (sandboxAppId: string | undefined) =>
      findLogin(
        desktop({
          list: [
            fakeWindow("7", {
              desktopId: "org.gnome.Geary",
              sandboxAppId,
              sandboxed: true,
            }),
          ],
          loginForm: () =>
            Promise.resolve(Ok(Some({ password: "p", username: "u" }))),
        }),
        geary,
      );

    it("goes by the id its sandbox gives it, not its own", async () => {
      expect(await asked("com.example.Game")).toMatchObject({
        url: "https://com-example-game.domicile-app/",
      });
    });

    it("finds none when its sandbox gives it no id", async () => {
      expect(await asked(undefined)).toBeUndefined();
    });
  });

  describe("in an app's page", () => {
    it("uses the app's own address for a page of its own", async () => {
      const { typed } = viewShowing("4", {
        password: true,
        url: "",
        username: false,
      });

      const found = await findLogin(desktop({}), electron("com.example.Chat"));

      expect(found).toMatchObject({
        password: true,
        site: undefined,
        url: "https://com-example-chat.domicile-app/",
        username: false,
      });
      expect(await found?.fill({ password: "pw" })).toBe(true);
      expect(typed).toEqual([{ password: "pw" }]);
    });

    it("uses the site the engine loaded the form from", async () => {
      viewShowing("4", {
        password: true,
        url: "https://chat.example.com/login",
        username: true,
      });

      // Even with no app id: the site names itself.
      expect(await findLogin(desktop({}), electron(""))).toMatchObject({
        site: "chat.example.com",
        url: "https://chat.example.com/login",
      });
    });

    it("finds none with no address in a page a site serves", async () => {
      const { view } = viewShowing("4", {
        password: true,
        url: "",
        username: true,
      });
      Object.assign(view, { url: "http://other.example/" });

      expect(
        await findLogin(desktop({}), electron("com.example.Chat")),
      ).toBeUndefined();
    });

    it("takes a page this machine serves as the app's own", async () => {
      const { view } = viewShowing("4", {
        password: true,
        url: "",
        username: true,
      });
      Object.assign(view, { url: "http://localhost:3000/" });

      expect(
        await findLogin(desktop({}), electron("com.example.Chat")),
      ).toMatchObject({ url: "https://com-example-chat.domicile-app/" });
    });

    it("asks the app's view with the keyboard over its window's page", async () => {
      viewShowing("4", null);
      const { view } = viewShowing("9", {
        password: true,
        url: "https://chat.example.com/",
        username: true,
      });
      view.focus();

      expect(
        await findLogin(desktop({}), electron("com.example.Chat")),
      ).toMatchObject({ site: "chat.example.com" });
    });

    it.each([
      ["another site", "https://other.example/login"],
      ["the app's own page", ""],
    ])("fills nothing once the page is %s", async (_, url) => {
      const { typed, view } = viewShowing("4", {
        password: true,
        url: "https://chat.example/login",
        username: true,
      });
      const found = await findLogin(desktop({}), electron("com.example.Chat"));

      Object.assign(view, {
        loginForm: () =>
          Promise.resolve({ password: true, url, username: true }),
      });

      expect(await found?.fill({ password: "pw" })).toBe(false);
      expect(typed).toEqual([]);
    });

    it("fills nothing once the page shows no form", async () => {
      const { typed, view } = viewShowing("4", {
        password: true,
        url: "https://chat.example/login",
        username: true,
      });
      const found = await findLogin(desktop({}), electron("com.example.Chat"));

      Object.assign(view, { loginForm: () => Promise.resolve(null) });

      expect(await found?.fill({ password: "pw" })).toBe(false);
      expect(typed).toEqual([]);
    });

    it("fills a form that moved to another page of its site", async () => {
      const { typed, view } = viewShowing("4", {
        password: true,
        url: "https://chat.example/login",
        username: true,
      });
      const found = await findLogin(desktop({}), electron("com.example.Chat"));

      Object.assign(view, {
        loginForm: () =>
          Promise.resolve({
            password: true,
            url: "https://chat.example/login/password",
            username: false,
          }),
      });

      expect(await found?.fill({ password: "pw" })).toBe(true);
      expect(typed).toEqual([{ password: "pw" }]);
    });

    it("finds none in a page that shows none", async () => {
      viewShowing("4", null);

      expect(
        await findLogin(desktop({}), electron("com.example.Chat")),
      ).toBeUndefined();
    });
  });
});
