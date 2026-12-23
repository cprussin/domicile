import { describe, expect, it } from "bun:test";
import type { Option } from "@cprussin/option-result";
import { None, Ok, Some } from "@cprussin/option-result";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { favicons } from "@domicile-desktop/system-apps/favicons";
import {
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import { EMAIL } from "./held-google.fixture";
import { mailNotices } from "./mail-notices";

const ACCOUNT = { email: EMAIL, nickname: "Work" };

const MAIL = {
  from: "Sender 1",
  id: "m1",
  receivedAt: 1,
  subject: "Subject 1",
  threadId: "a1",
};

describe("mail notices", () => {
  it("send only the recorded calls", async () => {
    const { host, sent } = recordingHost({
      "/org/freedesktop/Notifications CloseNotification": [],
      "/org/freedesktop/Notifications Notify": [7],
    });
    const { browser, session } = new FakeDesktop().domicile;
    const desk = { browser, dbus: appDesktop(host).dbus, session };
    const noticesWith = (icon: Option<string>) =>
      mailNotices(
        desk,
        favicons(() => Promise.resolve(Ok(icon))),
      );
    const themed = noticesWith(None());

    await themed(ACCOUNT, { arrived: [MAIL], read: [] });
    await noticesWith(Some("data:image/x-icon;base64,AAABAA=="))(ACCOUNT, {
      arrived: [MAIL],
      read: [],
    });
    await themed(ACCOUNT, { arrived: [], read: ["m1"] });

    // The second notices listen for presses too.
    const [listens, notifies, ...rest] = unlockedCalls("mail-notices");
    expect(sent).toEqual([listens, notifies, listens, ...rest]);
  });
});
