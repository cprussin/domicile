import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import type { Extension } from "@domicile-desktop/sdk/extension";
import type { WebViewLogin } from "@domicile-desktop/sdk/webview-element";
import { WEBVIEW_PAGE_CHANGE_EVENT } from "@domicile-desktop/sdk/webview-element";

import { quietLogin } from "./quiet-login";

const MANAGER = {
  chord: undefined,
  command: "autofill_login",
  counts: true,
  id: "bitwarden",
};

const REQUEST = {
  password: "Password",
  style: "",
  submit: "Fill in",
  title: "Mail",
  url: "https://mail.domicile-app/",
};

const LOGIN = { password: "pw" };

/** A quiet ask of a password manager, and each side of it. */
const quietAsk = (badge: string) => {
  const extension = { badgeText: badge, id: "bitwarden" };
  const listeners = new Set<() => void>();
  const ran: string[] = [];
  const asked: string[] = [];
  const view = document.createElement("webview");
  let answer: (login: WebViewLogin | null) => void = () => undefined;
  Object.assign(view, {
    askForLogin: ({ url }: { url: string }) => {
      asked.push(url);
      return new Promise<WebViewLogin | null>((resolve) => {
        answer = resolve;
      });
    },
    loading: false,
    url: "",
  });
  const off = new AbortController();
  const login = quietLogin({
    extensions: {
      get list() {
        return [extension as Extension];
      },
      on: (_, listener) => {
        listeners.add(listener as () => void);
        return () => {
          listeners.delete(listener as () => void);
        };
      },
      runCommand: (id, name) => {
        ran.push(`${id} ${name}`);
      },
    },
    manager: MANAGER,
    request: REQUEST,
    signal: off.signal,
    view,
  });
  return {
    answers: async (given: WebViewLogin | null) => {
      answer(given);
      await settled();
    },
    asked,
    badges: async (text: string) => {
      extension.badgeText = text;
      for (const listener of listeners) {
        listener();
      }
      await settled();
    },
    listeners,
    loads: async () => {
      Object.assign(view, { url: "about:blank" });
      view.dispatchEvent(new Event(WEBVIEW_PAGE_CHANGE_EVENT));
      await settled();
    },
    login,
    off,
    ran,
  };
};

/** Lets every settled promise's callbacks run. */
const settled = async () => {
  for (let turn = 0; turn < 20; turn += 1) {
    await Promise.resolve();
  }
};

/** Waits `milliseconds` of the fake clock. */
const wait = async (milliseconds: number) => {
  jest.advanceTimersByTime(milliseconds);
  await settled();
};

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe(quietLogin, () => {
  it("has the manager fill its one match", async () => {
    const ask = quietAsk("");
    await ask.loads();
    expect(ask.asked).toEqual([REQUEST.url]);
    expect(ask.ran).toEqual([]);

    await ask.badges("1");
    expect(ask.ran).toEqual(["bitwarden autofill_login"]);
    await ask.answers(LOGIN);

    expect(await ask.login).toEqual(LOGIN);
  });

  it("tells the manager again until it fills, as Bitwarden counts before it can fill", async () => {
    const ask = quietAsk("");
    await ask.loads();
    await ask.badges("1");
    await wait(300);
    expect(ask.ran).toEqual([
      "bitwarden autofill_login",
      "bitwarden autofill_login",
    ]);

    await ask.answers(LOGIN);
    await wait(2000);

    expect(await ask.login).toEqual(LOGIN);
    expect(ask.ran).toHaveLength(2);
  });

  it("stops telling the manager once called off", async () => {
    const ask = quietAsk("");
    await ask.loads();
    await ask.badges("1");
    ask.off.abort();
    await wait(1000);

    expect(ask.ran).toEqual(["bitwarden autofill_login"]);
  });

  it("asks once the last page's count is gone, so that count is not taken for this one's", async () => {
    const ask = quietAsk("1");
    await ask.loads();
    expect(ask.asked).toEqual([]);

    await ask.badges("");

    expect(ask.asked).toEqual([REQUEST.url]);
    expect(ask.ran).toEqual([]);
  });

  it("leaves several matches to the user", async () => {
    const ask = quietAsk("");
    await ask.loads();
    await ask.badges("2");

    expect(await ask.login).toBeUndefined();
    expect(ask.ran).toEqual([]);
  });

  it("takes what the manager fills on its own", async () => {
    const ask = quietAsk("");
    await ask.loads();
    await ask.answers(LOGIN);

    expect(await ask.login).toEqual(LOGIN);
    expect(ask.ran).toEqual([]);
  });

  it("gives up on a manager that counts nothing, as a locked one", async () => {
    const ask = quietAsk("");
    await ask.loads();
    await wait(1000);

    expect(await ask.login).toBeUndefined();
  });

  it("gives up on a page that never loads", async () => {
    const ask = quietAsk("");
    await wait(1000);

    expect(await ask.login).toBeUndefined();
  });

  it("gives up on a manager that never fills its match", async () => {
    const ask = quietAsk("");
    await ask.loads();
    await ask.badges("1");
    await wait(2000);

    expect(await ask.login).toBeUndefined();
  });

  it("runs nothing once called off", async () => {
    const ask = quietAsk("");
    await ask.loads();
    ask.off.abort();
    await ask.badges("1");

    expect(ask.ran).toEqual([]);
    expect(ask.listeners.size).toBe(0);
  });
});
