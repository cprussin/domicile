import { describe, expect, it } from "bun:test";

import type {
  DisplayMediaMessage,
  DisplayMediaRequest,
  IncomingDisplayMediaRequest,
} from "./display-media.ts";
import { createDisplayMedia } from "./display-media.ts";

const request = (
  more: Partial<IncomingDisplayMediaRequest> = {},
): IncomingDisplayMediaRequest => ({
  ask: 7,
  audio: true,
  frame: { process: 4, routing: 5 },
  main_frame: true,
  security_origin: "https://a.test/",
  session: "persist:a",
  type: "display_media_request",
  user_gesture: true,
  video: true,
  window: 1,
  ...more,
});

/** The frames of windows 1 and 2, by identity as the host's are. */
const FRAME = { of: 1 };
const OTHER = { of: 2 };

const setUp = () => {
  const sent: DisplayMediaMessage[] = [];
  const media = createDisplayMedia((message) => sent.push(message), {
    frameOf: () => FRAME,
    windowOf: (value) => [FRAME, OTHER].find((frame) => frame === value)?.of,
  });
  return { ...media, sent };
};

/** What the engine is told when the handler gives `streams`. */
const answerTo = (streams: unknown, more = {}) => {
  const { forSession, hear, sent } = setUp();
  forSession("persist:a")((_request, callback) => {
    callback(streams);
  });
  sent.length = 0;
  let thrown: string | undefined;
  try {
    hear(request(more));
  } catch (error) {
    thrown = String(error);
  }
  return { sent, thrown };
};

const refused: DisplayMediaMessage = {
  ask: 7,
  audio: false,
  share: "nothing",
  type: "display_media_answer",
};
const shared = (
  share: "picked" | "window",
  audio: boolean,
  window?: number,
): Extract<DisplayMediaMessage, { type: "display_media_answer" }> => ({
  ask: 7,
  audio,
  share,
  type: "display_media_answer",
  ...(window === undefined ? {} : { window }),
});

describe(createDisplayMedia, () => {
  it("tells the engine whether a session has a handler", () => {
    const { forSession, sent } = setUp();
    const set = forSession("persist:a");

    set(() => undefined);
    set(null);

    expect(sent).toEqual([
      { handle: true, session: "persist:a", type: "display_media_handler" },
      { handle: false, session: "persist:a", type: "display_media_handler" },
    ]);
  });

  it("asks the handler as Electron does", () => {
    const { forSession, hear } = setUp();
    const asked: DisplayMediaRequest[] = [];
    forSession("persist:a")((incoming) => asked.push(incoming));

    hear(request());

    expect(asked).toEqual([
      {
        audioRequested: true,
        frame: FRAME,
        securityOrigin: "https://a.test/",
        userGesture: true,
        videoRequested: true,
      },
    ]);
  });

  it("opens the desktop's picker for desktopCapturer's source", () => {
    for (const id of ["screen:0:0", "window:0:0"]) {
      expect(
        answerTo({ audio: "loopback", video: { id, name: "Screen" } }),
      ).toEqual({
        sent: [shared("picked", true)],
        thrown: undefined,
      });
    }
  });

  it("shares a window by its getMediaSourceId() or its frame", () => {
    const window2 = [shared("window", false, 2)];
    expect(
      answerTo({ video: { id: "window:2:0", name: "Mine" } }).sent,
    ).toEqual(window2);
    expect(answerTo({ video: OTHER }).sent).toEqual(window2);
  });

  it("shares any page's sound, with any picture", () => {
    for (const [video, share] of [
      [OTHER, shared("window", true, 2)],
      [{ id: "screen:0:0", name: "Screen" }, shared("picked", true)],
    ] as const) {
      expect(answerTo({ audio: FRAME, video }).sent).toEqual([
        { ...share, mute: true, sound_window: 1 },
      ]);
    }
  });

  it("plays a shared page aloud too when the app says so", () => {
    const share = { ...shared("window", true, 2), sound_window: 2 };
    for (const [enableLocalEcho, mute] of [
      [true, false],
      [false, true],
    ]) {
      expect(
        answerTo({ audio: OTHER, enableLocalEcho, video: OTHER }).sent,
      ).toEqual([{ ...share, mute }]);
    }
  });

  it("shares what is shared's own sound for a loopback device", () => {
    const own = shared("window", true, 2);
    for (const audio of ["loopback", { id: "loopback", name: "Mine" }]) {
      expect(answerTo({ audio, video: OTHER }).sent).toEqual([own]);
    }
    expect(answerTo({ audio: "loopbackWithMute", video: OTHER }).sent).toEqual([
      { ...own, mute: true },
    ]);
  });

  it("shares no sound the page didn't ask for", () => {
    expect(
      answerTo({ audio: OTHER, video: OTHER }, { audio: false }).sent,
    ).toEqual([shared("window", false, 2)]);
  });

  it("shares nothing with a sound device it doesn't have", () => {
    for (const audio of ["all", { id: "all", name: "All" }]) {
      expect(answerTo({ audio, video: FRAME })).toEqual({
        sent: [refused],
        thrown: undefined,
      });
    }
  });

  it("shares nothing when the handler gives nothing", () => {
    for (const nothing of [undefined, null]) {
      expect(answerTo(nothing)).toEqual({ sent: [refused], thrown: undefined });
    }
  });

  it("shares nothing for a source it doesn't know", () => {
    for (const id of ["", "window:9999999999:0", "tab:1:2", "window:1"]) {
      expect(answerTo({ video: { id, name: "Odd" } }).sent).toEqual([refused]);
    }
  });

  it("refuses and says why, as Electron does, when streams are wrong", () => {
    for (const [streams, why] of [
      [7, "null or a valid object"],
      [{}, "no video stream was provided"],
      [{ audio: "loopback" }, "no video stream was provided"],
      [{ video: "screen:0:0" }, "video must be a WebFrameMain"],
      [{ video: { id: "screen:0:0" } }, "video must be a WebFrameMain"],
      [{ audio: { id: "all" }, video: FRAME }, "audio must be a WebFrameMain"],
    ] as const) {
      const { sent, thrown } = answerTo(streams);
      expect(sent).toEqual([refused]);
      expect(thrown).toContain(why);
    }
  });

  it("refuses when the handler throws or is gone", () => {
    const { forSession, hear, sent } = setUp();
    forSession("persist:a")(() => {
      throw new Error("no idea");
    });
    sent.length = 0;

    expect(() => {
      hear(request());
    }).toThrow("no idea");
    hear(request({ session: "" }));

    expect(sent).toEqual([refused, refused]);
  });

  it("answers once", () => {
    const { forSession, hear, sent } = setUp();
    forSession("persist:a")((_request, callback) => {
      callback();
      callback({ video: FRAME });
    });
    sent.length = 0;

    hear(request());

    expect(sent).toEqual([refused]);
  });

  it("takes only a function or null", () => {
    const { forSession } = setUp();
    const set = forSession("") as (handler: unknown) => void;

    expect(() => {
      set("yes");
    }).toThrow("Must pass null or function");
  });
});
