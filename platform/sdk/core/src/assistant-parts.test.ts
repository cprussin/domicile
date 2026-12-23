import { describe, expect, it } from "bun:test";
import {
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import { AssistantAnswer, assistant } from "./assistant";
import { appDesktop } from "./desktop/app-desktop";

describe(assistant, () => {
  it("sends only the recorded calls", async () => {
    const { host, sent } = recordingHost();
    const { answer, ask, cancelSignIn, clear, signIn, signOut, stop, watch } =
      assistant(appDesktop(host));

    await new Promise<void>((resolve) => {
      const end = watch(() => {
        end();
        resolve();
      });
    });
    await ask({
      model: undefined,
      pass: undefined,
      programs: true,
      text: "Open my mail",
      window: undefined,
      withheld: [],
    });
    await answer("7", AssistantAnswer.Yes);
    await stop();
    await clear();
    await signIn();
    await cancelSignIn();
    await signOut();

    expect(sent).toEqual(unlockedCalls("assistant"));
  });
});
