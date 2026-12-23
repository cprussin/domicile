import { describe, expect, it } from "bun:test";
import type {
  Progress,
  Reading,
} from "@domicile-desktop/manganese-dictation/programs";
import { createSpeaking } from "./create-speaking";
import { Voice } from "./state";

/** A voice whose programs the test plays. */
const played = () => {
  const did: string[] = [];
  const said: string[] = [];
  const voices: Voice[] = [];
  const at: {
    downloading: PromiseWithResolvers<void>;
    progress: ((progress: Progress) => void) | undefined;
    read: ((reading: Reading) => void) | undefined;
    reading: PromiseWithResolvers<void>;
  } = {
    downloading: Promise.withResolvers<void>(),
    progress: undefined,
    read: undefined,
    reading: Promise.withResolvers<void>(),
  };
  const speaking = createSpeaking({
    download: (onProgress) => {
      did.push("download");
      at.downloading = Promise.withResolvers<void>();
      at.progress = onProgress;
      return {
        ended: at.downloading.promise,
        stop: () => did.push("stop download"),
      };
    },
    onSaid: () => said.push("said"),
    onVoice: (voice) => voices.push(voice),
    read: (text, onReading) => {
      did.push(`say ${text}`);
      at.reading = Promise.withResolvers<void>();
      at.read = onReading;
      return { ended: at.reading.promise, stop: () => did.push("quiet") };
    },
    report: () => did.push("reported"),
  });
  return { at, did, said, speaking, voices };
};

/** Lets what the last call started settle. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe(createSpeaking, () => {
  it("speaks until all is said", async () => {
    const { at, said, speaking, voices } = played();
    speaking.say("Hi.");
    at.read?.({ kind: "speaking" });
    expect(said).toEqual([]);
    at.reading.resolve();
    await settled();
    expect(said).toEqual(["said"]);
    expect(voices).toEqual([Voice.Speaking(), Voice.Quiet()]);
  });

  it("is quiet when it fails, and says why", async () => {
    const { at, did, speaking, voices } = played();
    speaking.say("Hi.");
    at.read?.({ kind: "speaking" });
    at.reading.reject(new Error("no speaker"));
    await settled();
    expect(did).toEqual(["say Hi.", "reported"]);
    expect(voices.at(-1)).toEqual(Voice.Quiet());
  });

  it("downloads its voice once asked, then says what waited", async () => {
    const { at, did, speaking, voices } = played();
    speaking.say("Hi.");
    at.read?.({ bytes: 9, kind: "not_downloaded" });
    at.reading.resolve();
    await settled();
    expect(voices).toEqual([Voice.Offered(9)]);
    speaking.download();
    at.progress?.({ bytes: 9, held: 4 });
    expect(voices.at(-1)).toEqual(Voice.Downloading(4, 9));
    at.downloading.resolve();
    await settled();
    expect(voices.at(-1)).toEqual(Voice.Quiet());
    expect(did.at(-1)).toBe("say Hi.");
  });

  it("offers its download only once", async () => {
    const { at, speaking, voices } = played();
    speaking.say("Hi.");
    at.read?.({ bytes: 9, kind: "not_downloaded" });
    speaking.hush();
    speaking.say("Bye.");
    at.read?.({ bytes: 9, kind: "not_downloaded" });
    await settled();
    expect(voices).toEqual([Voice.Offered(9), Voice.Quiet()]);
  });

  it("goes on downloading when hushed, and then says nothing", async () => {
    const { at, did, speaking, voices } = played();
    speaking.say("Hi.");
    at.read?.({ bytes: 9, kind: "not_downloaded" });
    speaking.download();
    speaking.hush();
    at.progress?.({ bytes: 9, held: 9 });
    expect(voices.at(-1)).toEqual(Voice.Downloading(9, 9));
    at.downloading.resolve();
    await settled();
    expect(voices.at(-1)).toEqual(Voice.Quiet());
    expect(did.filter((what) => what === "say Hi.")).toHaveLength(1);
  });

  it("says nothing it was told to skip once it is downloaded", async () => {
    const { at, did, speaking, voices } = played();
    speaking.say("Hi.");
    at.read?.({ bytes: 9, kind: "not_downloaded" });
    at.reading.resolve();
    await settled();
    speaking.skip();
    expect(voices).toEqual([Voice.Offered(9)]);
    speaking.download();
    at.downloading.resolve();
    await settled();
    expect(did).toEqual(["say Hi.", "download"]);
  });

  it("lets the user try a failed download again, or stop one", async () => {
    const { at, did, speaking, voices } = played();
    speaking.download();
    at.downloading.reject(new Error("offline"));
    await settled();
    expect(voices.at(-1)).toEqual(Voice.NotDownloaded());
    speaking.download();
    speaking.stopDownload();
    expect(voices.at(-1)).toEqual(Voice.Quiet());
    expect(did).toEqual(["download", "reported", "download", "stop download"]);
  });
});
