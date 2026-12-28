import { describe, expect, it } from "bun:test";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import {
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import { curlFetch } from "./curl";

describe("the web pages it reads", () => {
  it("are fetched by only the recorded call", async () => {
    const { host, sent } = recordingHost();

    await curlFetch(appDesktop(host))("https://a.example/");

    expect(sent).toEqual(unlockedCalls("system-apps"));
  });
});
