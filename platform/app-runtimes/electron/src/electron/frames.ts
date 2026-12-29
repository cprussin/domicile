// The frames of a page the engine names in its navigation events: the main
// frame, and an object for each other frame. The engine runs the app's
// scripts only in a page's main frame, and its IPC too but in a page with
// nodeIntegrationInSubFrames. So the others say who they are and where they
// are, and send.

import { EventEmitter } from "node:events";
import type { z } from "zod";

import type { WireFrame } from "../engine.ts";
import type { leavingPageSchema } from "../engine-wire-schemas.ts";

/** What a page's main frame needs to stand for the engine's main frame. */
export type IdentifiedFrame = {
  readonly identify: (frame: WireFrame) => void;
  readonly processId: number;
  readonly routingId: number;
};

/** Sends `args` on `channel` to `frame`'s ipcRenderer. */
export type SendToFrame = (
  frame: WireFrame,
  channel: string,
  args: readonly unknown[],
) => void;

/** A frame of a page but its main frame, as Electron's events give one. */
export class SubFrame<Top> extends EventEmitter {
  #url = "";
  /** Its document's origin, as the engine committed it. */
  #origin = "null";
  /** Its document went with the main frame's, and it with it. */
  #gone = false;

  readonly processId: number;
  readonly routingId: number;
  readonly top: Top;
  readonly #send: SendToFrame | undefined;

  constructor(
    processId: number,
    routingId: number,
    top: Top,
    send: SendToFrame | undefined,
  ) {
    super();
    this.processId = processId;
    this.routingId = routingId;
    this.top = top;
    this.#send = send;
  }

  get url() {
    return this.#url;
  }
  get origin() {
    return this.#origin;
  }
  get detached() {
    return this.#gone;
  }
  /** The engine committed a document at `url`, of `origin`, in it. */
  readonly committed = (url: string, origin: string) => {
    this.#url = url;
    this.#origin = origin;
  };
  readonly isDestroyed = () => this.#gone;
  /** The main frame's new document took this frame's away. */
  readonly destroy = () => {
    this.#gone = true;
  };
  readonly executeJavaScript = (_code: string) =>
    Promise.reject(new Error(MAIN_FRAME_ONLY));
  readonly send = (channel: string, ...args: unknown[]) => {
    if (this.#send === undefined) {
      throw new Error(NO_PRELOAD);
    } else {
      this.#send(
        { process: this.processId, routing: this.routingId },
        channel,
        args,
      );
    }
  };
  readonly postMessage = (_channel: string) => {
    throw new Error(MAIN_FRAME_ONLY);
  };
}

/**
 * The main frame of a page another has replaced, whose unload still sends: an
 * event's `senderFrame`, so an app that checks who sent it sees that page.
 * What the app sends it goes nowhere, as nothing in it hears any more.
 */
class LeavingFrame<Page> extends EventEmitter {
  readonly page: Page;
  readonly processId: number;
  readonly routingId: number;
  readonly url: string;
  readonly origin: string;
  readonly detached = true;
  readonly parent = null;

  constructor(
    { frame, origin, url }: z.infer<typeof leavingPageSchema>,
    page: Page,
  ) {
    super();
    this.page = page;
    this.processId = frame.process;
    this.routingId = frame.routing;
    this.url = url;
    this.origin = origin;
  }

  get top() {
    return this;
  }
  readonly isDestroyed = () => false;
  readonly executeJavaScript = (_code: string) =>
    Promise.reject(new Error("the frame's page was replaced"));
  readonly send = (_channel: string) => undefined;
  readonly postMessage = (_channel: string) => undefined;
}

/** The frame that sent the IPC of `page`, if another has replaced it. */
export const leavingFrame = <Page>(
  {
    leaving,
  }: { readonly leaving?: z.infer<typeof leavingPageSchema> | undefined },
  page: Page,
): LeavingFrame<Page> | undefined =>
  leaving === undefined ? undefined : new LeavingFrame(leaving, page);

const MAIN_FRAME_ONLY =
  "Domicile's engine runs the app's scripts and passes its ports only in a page's main frame";
const NO_PRELOAD =
  "a page's frame has a preload to hear IPC only in a sandboxed page with nodeIntegrationInSubFrames";

/**
 * The frames of a page whose main frame is `main`: each `frame` the engine
 * names, the main frame when it is that (`isMain`, or its ids), or null for
 * none. `send` reaches the others' preloads, for a page that has it in them.
 */
export const createFrames = <Main extends IdentifiedFrame>(
  main: Main,
  send?: SendToFrame,
) => {
  const others = new Map<string, SubFrame<Main>>();
  // The main frame of the page shown, and those of the pages before it. Not
  // `main`'s own ids, which can lag behind a commit.
  let shown: string | undefined;
  const replaced = new Set<string>();
  const frame = (
    wire: WireFrame | undefined,
    isMain: boolean,
  ): Main | SubFrame<Main> | null => {
    if (wire === undefined) {
      return null;
    } else if (isMain) {
      main.identify(wire);
      return main;
    } else if (
      wire.process === main.processId &&
      wire.routing === main.routingId
    ) {
      return main;
    } else {
      const key = keyOf(wire);
      const known = others.get(key);
      const found =
        known ?? new SubFrame(wire.process, wire.routing, main, send);
      others.set(key, found);
      return found;
    }
  };
  return {
    /**
     * The frame that asked for something. A request can end after a
     * navigation took its frame away, so it says nothing new of the page's,
     * and one of a page since replaced names no frame: `main` is the next
     * page's. A frame not heard of yet is the next page's, whose first
     * requests can come before its commit.
     */
    asked: (wire: WireFrame, isMain: boolean): Main | SubFrame<Main> | null => {
      if (isMain) {
        return replaced.has(keyOf(wire)) ? null : main;
      } else {
        return (
          others.get(keyOf(wire)) ??
          new SubFrame(wire.process, wire.routing, main, send)
        );
      }
    },
    /** A new document in the main frame, `wire`: the old one's frames are gone. */
    clear: (wire: WireFrame | undefined) => {
      if (shown !== undefined) {
        replaced.add(shown);
      }
      shown = wire === undefined ? undefined : keyOf(wire);
      // Back shows a page's frame again.
      if (shown !== undefined) {
        replaced.delete(shown);
      }
      for (const other of others.values()) {
        other.destroy();
      }
      others.clear();
    },
    frame,
    /** The frame but the main frame with these ids, if the engine named one. */
    known: (processId: number, routingId: number) =>
      others.get(keyOf({ process: processId, routing: routingId })),
  };
};

const keyOf = ({ process, routing }: WireFrame) => `${process}:${routing}`;
