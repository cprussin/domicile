import { describe, expect, it } from "bun:test";
import {
  FakeDesktop,
  fakeBrowserWindow,
} from "@domicile-desktop/sdk/fake-desktop";

import { watchGmailWindows } from "./gmail-windows";

const browser = (id: string, url: string, title: string) =>
  fakeBrowserWindow(id, url, { title });

const INBOX = "https://mail.google.com/mail/u/0/#inbox";
const MESSAGE = "https://mail.google.com/mail/u/0/#inbox/FMfcgz";
const NEWS = "https://news.example.com/";

describe("watchGmailWindows", () => {
  it("calls back when a Gmail window opens, navigates, retitles or closes", () => {
    const fake = new FakeDesktop();
    const changes = { count: 0 };

    const stop = watchGmailWindows(fake.domicile, () => {
      changes.count += 1;
    });
    fake.set({ browser: { windows: [browser("1", INBOX, "Inbox (2)")] } });
    fake.set({ browser: { windows: [browser("1", MESSAGE, "Hello")] } });
    fake.set({ browser: { windows: [browser("1", INBOX, "Inbox (1)")] } });
    fake.set({ browser: { windows: [] } });
    stop();

    expect(changes.count).toBe(4);
  });

  it("ignores other windows, blank ones too, and stops", () => {
    const fake = new FakeDesktop();
    const changes = { count: 0 };
    const gmail = browser("1", INBOX, "Inbox (2)");

    const stop = watchGmailWindows(fake.domicile, () => {
      changes.count += 1;
    });
    fake.set({ browser: { windows: [gmail] } });
    fake.set({ browser: { windows: [gmail, browser("2", NEWS, "News")] } });
    fake.set({ browser: { windows: [gmail, browser("2", NEWS, "Sports")] } });
    fake.set({ browser: { windows: [gmail, browser("3", "", "")] } });
    stop();
    fake.set({ browser: { windows: [] } });

    expect(changes.count).toBe(1);
  });
});
