import { describe, expect, it } from "bun:test";
import type { Inbox as InboxType } from "@domicile-desktop/manganese-notifications/inbox";
import {
  Inbox,
  InboxReading,
} from "@domicile-desktop/manganese-notifications/inbox";
import { AppReuse } from "@domicile-desktop/sdk/desktop/browser";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { sharedWatch } from "@domicile-desktop/sdk-react/shared-watch";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";
import { act, renderHook } from "@testing-library/react";

import {
  backgroundAppsOf,
  launcherAppsOf,
  useInboxDrawer,
} from "./inbox-drawer";

const CHAT_URL = "https://chat.example.com/";

/** A Work inbox read from outside, and a Chat inbox in a window. */
const inboxes = () => {
  const reading: { send: (reading: InboxReading) => void } = {
    send: () => undefined,
  };
  const chat: {
    nextMatchCount:
      | ((selector: string, count: number) => Promise<number>)
      | undefined;
    send: (unread: number) => void;
  } = { nextMatchCount: undefined, send: () => undefined };
  const opened: (readonly unknown[])[] = [];
  const list: readonly InboxType[] = [
    Inbox.Watched({
      icon: EnvelopeSimpleIcon,
      name: "Work",
      notifiesAs: "Work",
      open: (_domicile, read) => {
        opened.push(["open work", read]);
      },
      read: () =>
        sharedWatch((onReading) => {
          reading.send = onReading;
          return () => undefined;
        }),
    }),
    Inbox.Window({
      appId: "chat",
      countUnread: (nextMatchCount, onUnread) => {
        chat.nextMatchCount = nextMatchCount;
        chat.send = onUnread;
        return () => {
          chat.nextMatchCount = undefined;
        };
      },
      icon: EnvelopeSimpleIcon,
      name: "Chat",
      notifiesAs: "chat.example.com",
      url: CHAT_URL,
    }),
  ];
  return { chat, list, opened, reading };
};

const drawer = () => {
  const { chat, list, opened, reading } = inboxes();
  const fake = new FakeDesktop();
  const hook = renderHook(() =>
    useInboxDrawer({
      domicile: fake.domicile,
      inboxes: list,
      onClose: () => {
        opened.push(["close"]);
      },
    }),
  );
  return { chat, fake, hook, opened, reading };
};

/** An inbox in window `appId`. */
const messagesIn = (appId: string): InboxType =>
  Inbox.Window({
    appId,
    countUnread: () => () => undefined,
    icon: EnvelopeSimpleIcon,
    name: appId,
    notifiesAs: appId,
    url: CHAT_URL,
  });

/** The app windows `fake` was asked to open. */
const appsOpened = (fake: FakeDesktop) =>
  fake.calls.filter(([name]) => name === "browser.openApp");

describe("useInboxDrawer", () => {
  it("reads every inbox, and adds up their unread conversations", () => {
    const { chat, fake, hook, reading } = drawer();
    act(() => {
      fake.openBrowser(CHAT_URL, {
        appId: "chat",
        isApp: true,
        profile: "default",
      });
    });

    act(() => {
      reading.send(InboxReading.Counted(12, 2));
      chat.send(3);
    });

    expect(hook.result.current.drawer.readings).toEqual([
      InboxReading.Counted(12, 2),
      InboxReading.Unread(3),
    ]);
    expect(hook.result.current.unread).toBe(5);
  });

  it("counts an inbox in a window in that window's page", () => {
    const { chat, fake } = drawer();
    act(() => {
      fake.openBrowser(CHAT_URL, {
        appId: "chat",
        isApp: true,
        profile: "default",
      });
    });

    chat.nextMatchCount?.("p.unread", 2).catch(() => {
      /* never answered */
    });

    expect(fake.calls).toContainEqual([
      "browser.nextMatchCount",
      "1",
      "p.unread",
      2,
    ]);
  });

  it("opens an inbox's window at start, hidden, when it has none", () => {
    const { fake } = drawer();

    act(() => {
      fake.set({ browser: { windows: [] } });
    });

    expect(appsOpened(fake)).toEqual([
      ["browser.openApp", CHAT_URL, { id: "chat", reuse: AppReuse.Focus }],
    ]);
  });

  it("opens no second window for an inbox with one", () => {
    const { fake } = drawer();

    act(() => {
      fake.set({ browser: { windows: [] } });
    });
    // The engine lists the window it opened, and lists again later.
    act(() => {
      fake.set({ browser: { windows: fake.domicile.browser.windows } });
    });

    expect(appsOpened(fake)).toHaveLength(1);
  });

  it("asks once for each of several inboxes' windows", () => {
    // Asked again, the browser brings the window up over the desktop.
    const work = messagesIn("work");
    const home = messagesIn("home");
    const fake = new FakeDesktop();
    const list = [work, home];
    renderHook(() =>
      useInboxDrawer({
        domicile: fake.domicile,
        inboxes: list,
        onClose: () => undefined,
      }),
    );

    fake.answer("browser.openApp", () => undefined);

    // The engine opens each window in turn, and lists them after each.
    act(() => {
      fake.set({ browser: { windows: [] } });
    });
    for (const appId of ["work", "home"]) {
      act(() => {
        fake.openBrowser(CHAT_URL, { appId, isApp: true });
      });
    }

    expect(appsOpened(fake)).toEqual([
      ["browser.openApp", CHAT_URL, { id: "work", reuse: AppReuse.Focus }],
      ["browser.openApp", CHAT_URL, { id: "home", reuse: AppReuse.Focus }],
    ]);
  });

  it("opens an inbox's window again once it is gone", () => {
    const { fake } = drawer();

    act(() => {
      fake.set({ browser: { windows: [] } });
    });
    act(() => {
      fake.set({ browser: { windows: [] } });
    });

    expect(appsOpened(fake)).toHaveLength(2);
  });

  it("opens an inbox read from outside with its reading, closing the drawer", () => {
    const { hook, opened, reading } = drawer();
    act(() => {
      reading.send(InboxReading.SignedOut());
    });

    act(() => {
      hook.result.current.drawer.onOpen(0);
    });

    expect(opened).toEqual([
      ["open work", InboxReading.SignedOut()],
      ["close"],
    ]);
  });

  it("brings up an inbox's window, closing the drawer", () => {
    const { fake, hook, opened } = drawer();

    act(() => {
      hook.result.current.drawer.onOpen(1);
    });

    expect(appsOpened(fake)).toEqual([
      ["browser.openApp", CHAT_URL, { id: "chat", reuse: AppReuse.Focus }],
    ]);
    expect(opened).toEqual([["close"]]);
  });

  it("brings up an inbox's window when its notification is pressed", () => {
    const { fake, hook, opened } = drawer();

    act(() => {
      hook.result.current.notificationPressed("chat.example.com");
    });

    expect(appsOpened(fake)).toEqual([
      ["browser.openApp", CHAT_URL, { id: "chat", reuse: AppReuse.Focus }],
    ]);
    expect(opened).toEqual([]);
  });

  it("leaves other notifications' presses to their senders", () => {
    const { fake, hook, opened } = drawer();

    act(() => {
      hook.result.current.notificationPressed("Work");
      hook.result.current.notificationPressed("other.example.com");
    });

    expect(appsOpened(fake)).toEqual([]);
    expect(opened).toEqual([]);
  });
});

describe(launcherAppsOf, () => {
  it("lists each inbox with a window, by its launcher name or else its name", () => {
    const { list } = inboxes();

    expect(
      launcherAppsOf([
        ...list,
        Inbox.Watched({
          app: { appId: "mail", url: "https://mail.example/" },
          icon: EnvelopeSimpleIcon,
          launcherName: "Email",
          name: "Home",
          notifiesAs: "Home",
          open: () => undefined,
          read: () => sharedWatch(() => () => undefined),
        }),
      ]),
    ).toEqual([
      { appId: "chat", name: "Chat", url: CHAT_URL },
      { appId: "mail", name: "Email", url: "https://mail.example/" },
    ]);
  });
});

describe(backgroundAppsOf, () => {
  it("is the app id of each inbox in a window", () => {
    expect(backgroundAppsOf(inboxes().list)).toEqual(["chat"]);
  });
});
