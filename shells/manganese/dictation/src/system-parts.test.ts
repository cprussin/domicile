import { describe, expect, it } from "bun:test";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import {
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import {
  downloadModel,
  Hearing,
  Model,
  readAloud,
  recordSpeech,
} from "./programs";
import { startTyping } from "./typing";

/** A desk that records the programs asked for, each of which fails. */
const recorded = () => {
  const { host, sent } = recordingHost();
  return {
    desk: {
      keyboard: new FakeDesktop().domicile.keyboard,
      processes: appDesktop(host).processes,
    },
    sent,
  };
};

describe("dictation", () => {
  it("starts only the recorded programs", async () => {
    const { desk, sent } = recorded();

    await Promise.allSettled([
      recordSpeech(desk, [], () => undefined).ended,
      recordSpeech(desk, [], () => undefined, Hearing.Live).ended,
      recordSpeech(desk, [], () => undefined, Hearing.UntilAPause).ended,
      downloadModel(desk, Model.Speech, () => undefined).ended,
    ]);

    expect(sent).toEqual(unlockedCalls("dictation"));
  });

  it("reads aloud with only the recorded programs", async () => {
    const { desk, sent } = recorded();

    await Promise.allSettled([
      readAloud(desk, "It rained.", () => undefined).ended,
      downloadModel(desk, Model.Voice, () => undefined).ended,
    ]);

    // The other is the text to read.
    expect(sent.slice(0, 2)).toEqual(unlockedCalls("assistant-voice"));
  });

  it("types with only the recorded program where no editor takes text", async () => {
    const { desk, sent } = recorded();

    await Promise.allSettled([
      startTyping(desk, () => Promise.resolve()).type("Hi.", false),
    ]);

    expect(sent).toEqual(unlockedCalls("dictation-typing"));
  });
});
