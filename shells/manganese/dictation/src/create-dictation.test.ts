import { describe, expect, it } from "bun:test";
import type { Dictation } from "./create-dictation";
import { createDictation } from "./create-dictation";
import type { Progress, Speech } from "./programs";
import { DictationState, KeptBecause } from "./state";

/** A dictation over programs the test plays, with window `a` focused. */
const played = ({
  lacks = 0,
  moved = false,
  ready = () => Promise.resolve(),
  refuses = false,
  shows = () => Promise.resolve(true),
  showsWords = true,
}: {
  /** The bytes of the tidying model, when it is not here. */
  lacks?: number;
  /** Whether the cursor left the words shown. */
  moved?: boolean;
  /** Settles once the window can be typed into. */
  ready?: () => Promise<void>;
  /** Whether the window refuses what is typed. */
  refuses?: boolean;
  /** Settles with whether the words need no other place to show. */
  shows?: (words: string) => Promise<boolean>;
  /** Whether words show before they are typed. */
  showsWords?: boolean;
} = {}) => {
  const did: string[] = [];
  const recordings: {
    say: (speech: Speech) => void;
    fail: (why: Error) => void;
  }[] = [];
  const downloads: {
    progress: (progress: Progress) => void;
    done: () => void;
    fail: (why: Error) => void;
  }[] = [];
  const tidying: { onChange: () => void; words: string } = {
    onChange: () => undefined,
    words: "tidy",
  };
  const dictation = createDictation({
    download: (progress) => {
      const { promise, reject, resolve } = Promise.withResolvers<void>();
      downloads.push({ done: resolve, fail: reject, progress });
      return { ended: promise, stop: () => did.push("stop download") };
    },
    now: () => 1000,
    record: (say) => {
      const { promise, reject } = Promise.withResolvers<void>();
      did.push("microphone on");
      recordings.push({ fail: reject, say });
      return {
        cancel: () => did.push("cancel"),
        ended: promise,
        stop: () => did.push("microphone off"),
      };
    },
    report: () => did.push("reported"),
    showsWords: () => showsWords,
    startTidying: (onChange) => {
      tidying.onChange = onChange;
      return {
        end: () => undefined,
        lacks: Promise.resolve(lacks),
        // Plays an "um" as nothing and a "~" as what is tidied.
        soFar: (said) => said.replace("um", "").replace("~", tidying.words),
        whole: (said) =>
          Promise.resolve(said.replace("um", "").replace("~", "tidied")),
      };
    },
    startTyping: () => ({
      end: () => did.push("left the editor"),
      moved: () => moved,
      ready,
      show: (words, follows) => {
        did.push(`showed ${words}${follows ? " after the last" : ""}`);
        return refuses ? Promise.reject(new Error("no")) : shows(words);
      },
      type: (said, follows) => {
        did.push(`typed ${said}${follows ? " after the last" : ""}`);
        return refuses ? Promise.reject(new Error("no")) : Promise.resolve();
      },
    }),
  });
  dictation.focus("a");
  return {
    dictation,
    did,
    download: () => last(downloads),
    recording: () => last(recordings),
    tidies: (words: string) => {
      tidying.words = words;
      tidying.onChange();
    },
  };
};

type Played = ReturnType<typeof played>;

const last = <T>(all: readonly T[]): T => {
  const found = all.at(-1);
  if (found === undefined) {
    throw new Error("the program was not started");
  } else {
    return found;
  }
};

/** Lets what the last call started settle. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe(createDictation, () => {
  it("types what was said once the chord is let go", async () => {
    const { dictation, did, recording } = played();
    dictation.press();
    // The microphone is not on yet, so nothing says it is.
    expect(dictation.state()).toEqual(DictationState.Idle());
    recording().say({ kind: "listening" });
    recording().say({ kind: "level", level: 0.5 });
    expect(dictation.state()).toEqual(
      DictationState.Listening(1000, [0.5], ""),
    );
    dictation.release();
    recording().say({ kind: "transcribing" });
    expect(dictation.state()).toEqual(DictationState.Writing(""));
    recording().say({ kind: "text", text: "Hi." });
    await settled();
    expect(dictation.state()).toEqual(DictationState.Idle());
    expect(did).toEqual([
      "microphone on",
      "microphone off",
      "showed Hi.",
      "typed Hi.",
      "left the editor",
    ]);
  });

  it("shows what was said so far in the window, while it has the keyboard", () => {
    const { dictation, did, recording } = played();
    dictation.press();
    recording().say({ kind: "listening" });
    recording().say({ kind: "partial", text: "We" });
    dictation.focus("b");
    recording().say({ kind: "partial", text: "We should" });
    dictation.focus("a");
    recording().say({ kind: "partial", text: "We should go" });
    dictation.cancel();
    recording().say({ kind: "partial", text: "We should go." });
    expect(did).toEqual([
      "microphone on",
      "showed We",
      "showed We should go",
      "cancel",
      "left the editor",
    ]);
  });

  it("shows and types what was said tidied", async () => {
    const { dictation, did, recording, tidies } = played();
    dictation.press();
    tidies("tidy");
    recording().say({ kind: "partial", text: "um" });
    recording().say({ kind: "partial", text: "~" });
    tidies("tidier");
    recording().say({ kind: "text", text: "~." });
    await settled();
    expect(did).toEqual([
      "microphone on",
      "showed tidy",
      "showed tidier",
      "showed tidier.",
      "typed tidied.",
      "left the editor",
    ]);
  });

  it("types nothing when only fillers were said", async () => {
    const { dictation, did, recording } = played();
    dictation.press();
    recording().say({ kind: "text", text: "um" });
    await settled();
    expect(dictation.state()).toEqual(DictationState.Idle());
    expect(did).toEqual(["microphone on", "left the editor"]);
  });

  it("offers the model that tidies, once", async () => {
    const { dictation, recording } = played({ lacks: 7 });
    for (const state of [
      DictationState.OfferedTidying(7),
      DictationState.Idle(),
    ]) {
      dictation.press();
      recording().say({ kind: "text", text: "Hi." });
      await settled();
      expect(dictation.state()).toEqual(state);
    }
  });

  it("offers both models at the first press", async () => {
    const { dictation, recording } = played({ lacks: 7 });
    dictation.press();
    recording().say({ bytes: 100, kind: "not_downloaded" });
    await settled();
    expect(dictation.state()).toEqual(DictationState.Offered(107));
  });

  it("goes on when the window refuses to show words", async () => {
    const { dictation, did, recording } = played({ refuses: true });
    dictation.press();
    recording().say({ kind: "listening" });
    recording().say({ kind: "partial", text: "We" });
    await settled();
    expect(did).toContain("reported");
    expect(dictation.state()).toEqual(DictationState.Listening(1000, [], "We"));
  });

  it("shows words the window can't until it is typed", async () => {
    const { dictation, recording } = played({
      shows: () => Promise.resolve(false),
    });
    dictation.press();
    recording().say({ kind: "listening" });
    recording().say({ kind: "partial", text: "We um" });
    await settled();
    recording().say({ kind: "level", level: 0.5 });
    expect(dictation.state()).toEqual(
      DictationState.Listening(1000, [0.5], "We "),
    );
    recording().say({ kind: "transcribing" });
    expect(dictation.state()).toEqual(DictationState.Writing("We "));
    recording().say({ kind: "text", text: "We go." });
    await settled();
    expect(dictation.state()).toEqual(DictationState.Idle());
    dictation.press();
    recording().say({ kind: "listening" });
    expect(dictation.state()).toEqual(DictationState.Listening(1000, [], ""));
  });

  it("shows words itself while their window lacks the keyboard", async () => {
    const { dictation, recording } = played();
    dictation.press();
    recording().say({ kind: "listening" });
    dictation.focus("b");
    recording().say({ kind: "partial", text: "We" });
    expect(dictation.state()).toEqual(DictationState.Listening(1000, [], "We"));
    dictation.focus("a");
    recording().say({ kind: "partial", text: "We go" });
    await settled();
    expect(dictation.state()).toEqual(DictationState.Listening(1000, [], ""));
  });

  it("shows no words until they are typed when it is not to", async () => {
    const { dictation, did, recording } = played({ showsWords: false });
    dictation.press();
    recording().say({ kind: "listening" });
    dictation.focus("b");
    recording().say({ kind: "partial", text: "We" });
    expect(dictation.state()).toEqual(DictationState.Listening(1000, [], ""));
    dictation.focus("a");
    recording().say({ kind: "text", text: "We go." });
    await settled();
    expect(did).toEqual(["microphone on", "typed We go.", "left the editor"]);
  });

  it("goes by the window's answer to the newest words", async () => {
    const first = Promise.withResolvers<boolean>();
    const { dictation, recording } = played({
      shows: (words) =>
        words === "We" ? first.promise : Promise.resolve(false),
    });
    dictation.press();
    recording().say({ kind: "listening" });
    recording().say({ kind: "partial", text: "We" });
    recording().say({ kind: "partial", text: "We go" });
    await settled();
    first.resolve(true);
    await settled();
    expect(dictation.state()).toEqual(
      DictationState.Listening(1000, [], "We go"),
    );
  });

  it("says when a dictation follows another in its window", async () => {
    const { dictation, did, recording } = played();
    for (const [window, text] of [
      ["a", "1"],
      ["a", "2"],
      ["b", "3"],
      ["a", "4"],
    ] as const) {
      dictation.focus(window);
      dictation.press();
      recording().say({ kind: "text", text });
      await settled();
    }
    expect(did.filter((what) => what.startsWith("typed"))).toEqual([
      "typed 1",
      "typed 2 after the last",
      "typed 3",
      "typed 4",
    ]);
  });

  it("types nothing when nothing was said", () => {
    const { dictation, did, recording } = played();
    dictation.press();
    dictation.release();
    recording().say({ kind: "text", text: "" });
    expect(dictation.state()).toEqual(DictationState.Idle());
    expect(did).not.toContain("typed ");
  });

  it("types nothing where the keyboard went, or once canceled, while a modifier is held", async () => {
    for (const [meanwhile, state] of [
      [
        (it: Dictation) => {
          it.cancel();
        },
        DictationState.Idle(),
      ],
      [
        (it: Dictation) => {
          it.focus("b");
        },
        DictationState.Kept("Hi.", KeptBecause.WindowChanged),
      ],
    ] as const) {
      const { promise, resolve } = Promise.withResolvers<void>();
      const { dictation, did, recording } = played({ ready: () => promise });
      dictation.press();
      recording().say({ kind: "text", text: "Hi." });
      meanwhile(dictation);
      resolve();
      await settled();
      expect(dictation.state()).toEqual(state);
      expect(did).not.toContain("typed Hi.");
    }
  });

  it("keeps what was said when the cursor left the words shown", async () => {
    const { dictation, did, recording } = played({ moved: true });
    dictation.press();
    recording().say({ kind: "partial", text: "Hi" });
    recording().say({ kind: "text", text: "Hi." });
    await settled();
    expect(dictation.state()).toEqual(
      DictationState.Kept("Hi.", KeptBecause.CursorMoved),
    );
    expect(did).not.toContain("typed Hi.");
  });

  it("keeps what was said when the keyboard moved, and lets it go", async () => {
    const { dictation, recording } = played();
    dictation.press();
    dictation.focus("b");
    recording().say({ kind: "text", text: "Hi." });
    await settled();
    expect(dictation.state()).toEqual(
      DictationState.Kept("Hi.", KeptBecause.WindowChanged),
    );
    dictation.dismiss();
    expect(dictation.state()).toEqual(DictationState.Idle());
  });

  it("keeps the words on the card through a dictation that says nothing", async () => {
    for (const ends of [
      ({ recording }: Played) => {
        recording().say({ kind: "text", text: "" });
      },
      ({ dictation }: Played) => {
        dictation.cancel();
      },
      async ({ recording }: Played) => {
        recording().fail(new Error("no microphone"));
        await settled();
      },
    ]) {
      const run = played({ refuses: true });
      run.dictation.press();
      run.recording().say({ kind: "text", text: "Hi." });
      await settled();
      const kept = DictationState.Kept("Hi.", KeptBecause.NotTyped);
      expect(run.dictation.state()).toEqual(kept);
      run.dictation.press();
      run.recording().say({ kind: "listening" });
      await ends(run);
      expect(run.dictation.state()).toEqual(kept);
    }
  });

  it("keeps what was said with no window to type into", async () => {
    const { dictation, recording } = played();
    dictation.focus(undefined);
    dictation.press();
    dictation.focus("a");
    recording().say({ kind: "text", text: "Hi." });
    await settled();
    expect(dictation.state()).toEqual(
      DictationState.Kept("Hi.", KeptBecause.NoWindow),
    );
  });

  it("keeps what the window refused", async () => {
    const { dictation, did, recording } = played({ refuses: true });
    dictation.press();
    recording().say({ kind: "text", text: "Hi." });
    await settled();
    expect(dictation.state()).toEqual(
      DictationState.Kept("Hi.", KeptBecause.NotTyped),
    );
    expect(did).toContain("reported");
  });

  it("drops what a canceled dictation says late", () => {
    const { dictation, did, recording } = played();
    dictation.press();
    recording().say({ kind: "listening" });
    dictation.cancel();
    recording().say({ kind: "text", text: "Hi." });
    // The chord comes up after Escape canceled it.
    dictation.release();
    expect(dictation.state()).toEqual(DictationState.Idle());
    expect(did).toEqual(["microphone on", "cancel", "left the editor"]);
  });

  it("runs one dictation at a time", () => {
    const { dictation, did } = played();
    dictation.press();
    dictation.release();
    dictation.press();
    expect(did).toEqual(["microphone on", "microphone off"]);
  });

  it("says when the microphone could not be heard", async () => {
    const { dictation, did, recording } = played();
    dictation.press();
    recording().fail(new Error("no parec"));
    await settled();
    expect(dictation.state()).toEqual(DictationState.Failed());
    expect(did).toContain("reported");
    // The microphone does not stay on with nothing to show it.
    expect(did).toContain("cancel");
  });

  it("offers the model at the first press, and downloads it", async () => {
    const { dictation, did, download, recording } = played();
    dictation.press();
    recording().say({ bytes: 100, kind: "not_downloaded" });
    await settled();
    expect(dictation.state()).toEqual(DictationState.Offered(100));
    dictation.download();
    download().progress({ bytes: 100, held: 40 });
    expect(dictation.state()).toEqual(DictationState.Downloading(40, 100));
    dictation.dismiss();
    download().progress({ bytes: 100, held: 60 });
    expect(dictation.state()).toEqual(DictationState.Idle());
    // A press brings the card back; there is nothing to dictate with yet.
    dictation.press();
    expect(dictation.state()).toEqual(DictationState.Downloading(60, 100));
    expect(did.filter((what) => what === "microphone on")).toHaveLength(1);
    download().done();
    await settled();
    expect(dictation.state()).toEqual(DictationState.Ready());
  });

  it("says when the download failed, and goes on with it", async () => {
    const { dictation, download } = played();
    dictation.download();
    download().fail(new Error("offline"));
    await settled();
    expect(dictation.state()).toEqual(DictationState.DownloadFailed());
    dictation.download();
    download().progress({ bytes: 100, held: 50 });
    expect(dictation.state()).toEqual(DictationState.Downloading(50, 100));
  });

  it("closes the card when the user stops the download", async () => {
    const { dictation, did, download } = played();
    dictation.download();
    download().progress({ bytes: 100, held: 50 });
    dictation.stopDownload();
    download().fail(new Error("stopped"));
    await settled();
    expect(dictation.state()).toEqual(DictationState.Idle());
    expect(did).toEqual(["stop download"]);
  });
});
