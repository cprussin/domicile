import { describe, expect, it } from "bun:test";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import {
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import { tellUser } from "./tell-user";

describe(tellUser, () => {
  it("sends only the recorded call", async () => {
    const { host, sent } = recordingHost({
      "/org/freedesktop/Notifications Notify": [7],
    });

    await tellUser(appDesktop(host), {
      what: "Your screenshot wasn't saved",
      why: "The disk is full",
    });

    expect(sent).toEqual(unlockedCalls("failure-notices"));
  });
});
