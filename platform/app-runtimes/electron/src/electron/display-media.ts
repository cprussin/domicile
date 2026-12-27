// The app's say in what its pages' getDisplayMedia() share, Electron's
// `session.setDisplayMediaRequestHandler`. The engine asks it once the
// permission request handler has allowed the capture. See "Desktop pieces" in
// docs/architecture/ELECTRON-APPS.md.

import type { z } from "zod";
import type { electronEventSchema } from "../engine-wire-schemas.ts";
import type { ElectronRequest } from "../engine-wire-types.ts";

/** Electron's `DisplayMediaRequestHandlerHandlerRequest`. */
export type DisplayMediaRequest = {
  /** Null once the page is gone. */
  readonly frame: unknown;
  readonly securityOrigin: string;
  readonly videoRequested: boolean;
  readonly audioRequested: boolean;
  readonly userGesture: boolean;
};

/**
 * Electron's handler: it calls `callback` once with the streams to share, or
 * with nothing to refuse. `video` is a `desktopCapturer` source or a
 * WebFrameMain; `audio` is a WebFrameMain, "loopback" or "loopbackWithMute", and
 * `enableLocalEcho` keeps a WebFrameMain's sound playing aloud too.
 */
export type DisplayMediaRequestHandler = (
  request: DisplayMediaRequest,
  callback: (streams?: unknown) => void,
) => void;

export type SetDisplayMediaRequestHandler = (
  handler: DisplayMediaRequestHandler | null,
  options?: { readonly useSystemPicker?: boolean },
) => void;

/** A page's getDisplayMedia() the engine asks a session's handler about. */
export type IncomingDisplayMediaRequest = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "display_media_request" }
>;

export type DisplayMediaMessage = Extract<
  ElectronRequest,
  { readonly type: "display_media_handler" | "display_media_answer" }
>;

type Answer = Extract<
  DisplayMediaMessage,
  { readonly type: "display_media_answer" }
>;
type Share = Omit<Answer, "ask" | "type">;

/** The app's pages, as the handler names them. */
type Pages = {
  /** The frame of window `window`'s page a request names, or null. */
  readonly frameOf: (request: IncomingDisplayMediaRequest) => unknown;
  /** The window whose page `value` is a frame of, if it is one. */
  readonly windowOf: (value: unknown) => number | undefined;
};

const NOTHING: Share = { audio: false, share: "nothing" };

/** The handlers of an app's sessions. `send` tells the engine of them. */
export const createDisplayMedia = (
  send: (message: DisplayMediaMessage) => void,
  { frameOf, windowOf }: Pages,
) => {
  /** By partition. */
  const handlers = new Map<string, DisplayMediaRequestHandler>();

  // `useSystemPicker` changes nothing, as on Electron for Linux, which has no
  // system picker but the one a screen source opens.
  const forSession =
    (session: string): SetDisplayMediaRequestHandler =>
    (handler) => {
      if (handler === null || handler === undefined) {
        handlers.delete(session);
      } else if (typeof handler === "function") {
        handlers.set(session, handler);
      } else {
        throw new TypeError("Must pass null or function");
      }
      send({
        handle: handlers.has(session),
        session,
        type: "display_media_handler",
      });
    };

  const hear = (incoming: IncomingDisplayMediaRequest) => {
    let answered = false;
    const answer = (share: Share) => {
      if (!answered) {
        answered = true;
        send({ ...share, ask: incoming.ask, type: "display_media_answer" });
      }
    };
    const handler = handlers.get(incoming.session);
    if (handler === undefined) {
      // Taken away as the engine asked.
      answer(NOTHING);
    } else {
      try {
        handler(
          {
            audioRequested: incoming.audio,
            frame: frameOf(incoming),
            securityOrigin: incoming.security_origin,
            userGesture: incoming.user_gesture,
            videoRequested: incoming.video,
          },
          (streams) => {
            try {
              answer(shareOf(streams, incoming.audio, windowOf));
            } catch (error) {
              answer(NOTHING);
              throw error;
            }
          },
        );
      } catch (error) {
        // An app that fails to choose hasn't shared anything.
        answer(NOTHING);
        throw error;
      }
    }
  };

  return { forSession, hear };
};

/** What `streams`, any value an app's JavaScript gives, shares. */
const shareOf = (
  streams: unknown,
  audioRequested: boolean,
  windowOf: Pages["windowOf"],
): Share => {
  if (streams === undefined || streams === null) {
    return NOTHING;
  } else if (typeof streams !== "object") {
    throw new TypeError(
      "Display Media Request streams callback must be called with null or a valid object",
    );
  } else if ("video" in streams) {
    const video = videoOf(streams.video, windowOf);
    const sound =
      audioRequested && "audio" in streams
        ? soundOf(streams.audio, streams, windowOf)
        : { audio: false };
    return video.share === "nothing" || sound === undefined
      ? NOTHING
      : { ...video, ...sound };
  } else {
    throw new TypeError(
      "Video was requested, but no video stream was provided",
    );
  }
};

/** What Electron's `video` shares. */
const videoOf = (
  video: unknown,
  windowOf: Pages["windowOf"],
): Omit<Share, "audio"> => {
  const framed = windowOf(video);
  if (framed !== undefined) {
    return { share: "window", window: framed };
  } else if (
    typeof video === "object" &&
    video !== null &&
    "id" in video &&
    typeof video.id === "string" &&
    "name" in video &&
    typeof video.name === "string"
  ) {
    const [, kind, number] = /^(screen|window):(\d+):\d+$/.exec(video.id) ?? [];
    const window = Number(number);
    if (kind === "screen" || (kind === "window" && window === 0)) {
      // desktopCapturer's one source, which stands for the desktop's picker.
      return { share: "picked" };
    } else if (kind === "window" && isWindowNumber(window)) {
      // A window's getMediaSourceId().
      return { share: "window", window };
    } else {
      return { share: "nothing" };
    }
  } else {
    throw new TypeError(
      "video must be a WebFrameMain or DesktopCapturerSource",
    );
  }
};

/**
 * The sound Electron's `audio` shares: a window's page, whatever is shared with
 * it, or what is shared. Nothing for a device the engine has none of, which
 * Electron fails to open.
 */
const soundOf = (
  audio: unknown,
  streams: object,
  windowOf: Pages["windowOf"],
): Omit<Share, "share" | "window"> | undefined => {
  const window = windowOf(audio);
  if (window === undefined) {
    switch (deviceOf(audio)) {
      case "loopback": {
        return { audio: true };
      }
      case "loopbackWithMute": {
        return { audio: true, mute: true };
      }
      default: {
        return undefined;
      }
    }
  } else {
    // Electron plays a shared page aloud no more, unless the app says so.
    const mute = !("enableLocalEcho" in streams && streams.enableLocalEcho);
    return { audio: true, mute, sound_window: window };
  }
};

/** The device `audio` names: itself, or its `id` as a source has one. */
const deviceOf = (audio: unknown): string => {
  if (typeof audio === "string") {
    return audio;
  } else if (
    typeof audio === "object" &&
    audio !== null &&
    "id" in audio &&
    typeof audio.id === "string" &&
    "name" in audio &&
    typeof audio.name === "string"
  ) {
    return audio.id;
  } else {
    throw new TypeError(
      'audio must be a WebFrameMain, "loopback" or "loopbackWithMute"',
    );
  }
};

/** Whether the engine takes `window` as a window's number, an int32. */
const isWindowNumber = (window: number) => window <= 0x7f_ff_ff_ff;
