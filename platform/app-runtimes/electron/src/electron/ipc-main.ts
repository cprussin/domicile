// The stand-in for Electron's `ipcMain`: what the pages of the app's windows
// send through their preloads' `ipcRenderer`.

import { EventEmitter } from "node:events";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";

import { apart, throwApart } from "../apart.ts";
import { appOwned } from "./app-owned.ts";
import type { MessagePortMain } from "./message-port-main.ts";

/** A frame an event names as its sender's. */
type SenderFrame = {
  readonly processId: number;
  readonly routingId: number;
};

/** The page a message came from: its window's `webContents`. */
export type IpcSender = {
  readonly id: number;
  readonly send: (channel: string, ...args: unknown[]) => void;
  /**
   * The page's own `webContents.ipc`, which hears only this page, ahead of
   * `ipcMain`.
   */
  readonly ipc?: IpcMain;
  /**
   * The page's main frame: an event's `senderFrame`, unless another frame
   * sent it. Apps check it before they answer (Slack drops a message without
   * one).
   */
  readonly mainFrame?: SenderFrame;
  /**
   * The page's `webContents` as an emitter: it says `ipc-message` and
   * `ipc-message-sync` ahead of every other listener, as in Electron.
   */
  readonly emit?: (event: string, ...args: unknown[]) => boolean;
  readonly listenerCount?: (event: string) => number;
};

/** A frame of a page but its main frame, with a preload that sends. */
export type IpcFrame = {
  readonly processId: number;
  readonly routingId: number;
  readonly send: (channel: string, ...args: unknown[]) => void;
};

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

/** What an `ipcMain.handle` handler gets first. */
export type IpcMainInvokeEvent = ReturnType<typeof invokeEvent>;

/** What an `ipcMain.on` listener gets first. */
export type IpcMainEvent = ReturnType<typeof messageEvent>;

/**
 * The `ipcMain` an Electron app sees, and what the host calls with each
 * page's `send` and `invoke`, each from the page's main frame or from `frame`,
 * whose arguments the app gets as its own (app-owned.ts). `rethrow` throws what
 * a `sendSync` listener threw, once the page has its answer.
 */
export const createIpcMain = (rethrow: typeof throwApart = throwApart) => {
  const ipcMain = new IpcMain();
  return {
    invoke: (
      sender: IpcSender,
      channel: string,
      args: unknown[],
      frame?: IpcFrame,
    ) =>
      (sender.ipc?.handles(channel) ? sender.ipc : ipcMain).invoked(
        sender,
        channel,
        args.map(appOwned),
        frame,
      ),
    ipcMain,
    /** A page's `ipcRenderer.postMessage`, with the ports that came with it. */
    post: (
      sender: IpcSender,
      channel: string,
      message: unknown,
      ports: readonly MessagePortMain[],
      frame?: IpcFrame,
    ) => {
      const owned = appOwned(message);
      for (const hears of [sender.ipc, ipcMain]) {
        emitHeard(
          hears,
          channel,
          { ...messageEvent(sender, frame), ports },
          owned,
        );
      }
    },
    receive: (
      sender: IpcSender,
      channel: string,
      args: unknown[],
      frame?: IpcFrame,
    ) => {
      const event = messageEvent(sender, frame);
      const owned = args.map(appOwned);
      sender.emit?.("ipc-message", event, channel, ...owned);
      emitHeard(sender.ipc, channel, event, ...owned);
      emitHeard(ipcMain, channel, event, ...owned);
    },
    /**
     * A page's `sendSync`, answered with the first `returnValue` a listener
     * sets, whenever it sets it: the page waits until then, as in Electron.
     * One nobody listens for fails, as nothing could answer it, and so does one
     * whose listener throws.
     */
    sendSync: (
      sender: IpcSender,
      channel: string,
      args: unknown[],
      frame?: IpcFrame,
    ): Promise<Result<{ readonly result: unknown }, string>> =>
      (sender.listenerCount?.("ipc-message-sync") ?? 0) +
        (sender.ipc?.listenerCount(channel) ?? 0) +
        ipcMain.listenerCount(channel) ===
      0
        ? Promise.resolve(
            Err(`Nothing listens for '${channel}' to set its returnValue`),
          )
        : new Promise((resolve) => {
            const event = syncEvent(sender, frame, resolve);
            const owned = args.map(appOwned);
            apart(
              () => {
                sender.emit?.("ipc-message-sync", event, channel, ...owned);
                emitHeard(sender.ipc, channel, event, ...owned);
                emitHeard(ipcMain, channel, event, ...owned);
              },
              (error) => {
                resolve(Err(String(error)));
                rethrow(error);
              },
            );
          }),
  };
};

/**
 * Emits on `channel` if anyone listens: a channel may be named `error`, which
 * an EventEmitter throws for when nobody does.
 */
const emitHeard = (
  emitter: IpcMain | undefined,
  channel: string,
  ...args: unknown[]
) => {
  if (emitter !== undefined && emitter.listenerCount(channel) > 0) {
    emitter.emit(channel, ...args);
  }
};

/**
 * Electron's `ipcMain`. A class because the app listens on it as an
 * `EventEmitter`.
 */
export class IpcMain extends EventEmitter {
  #handlers = new Map<string, Handler>();

  /** Answers each `ipcRenderer.invoke` on `channel`. One per channel. */
  readonly handle = (channel: string, handler: Handler) => {
    if (this.#handlers.has(channel)) {
      throw new Error(
        `Attempted to register a second handler for '${channel}'`,
      );
    }
    this.#handlers.set(channel, handler);
  };

  /** Answers the next `ipcRenderer.invoke` on `channel`, then stops. */
  readonly handleOnce = (channel: string, handler: Handler) => {
    this.handle(channel, (event, ...args) => {
      this.removeHandler(channel);
      return handler(event, ...args);
    });
  };

  /** Whether something answers invokes on `channel`. */
  readonly handles = (channel: string) => this.#handlers.has(channel);

  readonly removeHandler = (channel: string) => {
    this.#handlers.delete(channel);
  };

  /**
   * The handler's answer to an invoke, or why there is none. A handler that
   * throws fails the page's promise with what it threw, as in Electron: the
   * app's bug is the page's to see.
   */
  readonly invoked = async (
    sender: IpcSender,
    channel: string,
    args: unknown[],
    frame?: IpcFrame,
  ): Promise<Result<{ readonly result: unknown }, string>> => {
    const handler = this.#handlers.get(channel);
    if (handler === undefined) {
      return Err(`No handler registered for '${channel}'`);
    } else {
      try {
        return Ok({
          result: await handler(invokeEvent(sender, frame), ...args),
        });
      } catch (error) {
        return Err(String(error));
      }
    }
  };
}

const invokeEvent = (sender: IpcSender, frame: IpcFrame | undefined) => {
  const senderFrame = frame ?? sender.mainFrame;
  return {
    frameId: senderFrame?.routingId ?? 0,
    processId: senderFrame?.processId ?? 0,
    sender,
    senderFrame: senderFrame ?? null,
  };
};

const messageEvent = (sender: IpcSender, frame: IpcFrame | undefined) => ({
  ...invokeEvent(sender, frame),
  /** Answers on the `ipcRenderer` of the frame that sent it. */
  reply: (channel: string, ...args: unknown[]) => {
    (frame ?? sender).send(channel, ...args);
  },
});

/** A `sendSync`'s event: setting its `returnValue` answers the page. */
const syncEvent = (
  sender: IpcSender,
  frame: IpcFrame | undefined,
  answer: (result: Result<{ readonly result: unknown }, string>) => void,
) => {
  const set: { value?: unknown } = {};
  return {
    ...messageEvent(sender, frame),
    get returnValue(): unknown {
      return set.value;
    },
    set returnValue(result: unknown) {
      set.value = result;
      answer(Ok({ result }));
    },
  };
};
