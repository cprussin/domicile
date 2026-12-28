import { describe, expect, it } from "bun:test";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import {
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import type { Release } from "./portal-inhibit";
import { inhibitIdle } from "./portal-inhibit";

const PORTAL = "/org/freedesktop/portal/desktop";

describe("the idle inhibitor", () => {
  it("sends only the recorded calls", async () => {
    const { host, sent } = recordingHost({
      [`${PORTAL} Inhibit`]: [`${PORTAL}/request/1_45/t`],
    });

    const held = await inhibitIdle(
      appDesktop(host).dbus,
      "Kept awake from the bar",
    );
    const released = held.match({
      Err: ({ message }): ReturnType<Release> =>
        Promise.reject(new Error(message)),
      Ok: (release) => release(),
    });
    await released;

    expect(sent).toEqual(unlockedCalls("idle-inhibitor"));
  });
});
