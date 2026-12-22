// A client of a program an app module spawns for what its sandbox cannot
// reach, such as `domicile-app-host`. They speak framed JSON (`./frames`) on
// its stdin and stdout: each request carries an `id`, and the program answers
// it with a reply of the same `id`, or `refused` with why. A message without
// an `id` is an event.

import type { Result } from "@cprussin/option-result";
import type { Processes } from "@domicile-desktop/sdk/desktop/processes";
import type {
  Exit,
  Subprocess,
  SystemError,
} from "@domicile-desktop/sdk/system";
import { z } from "zod";

import { encodeFrame, frameDecoder } from "./frames";

/** Starts the program, with its stdin open. */
export type Spawn = () => ReturnType<Processes["spawn"]>;

/** What every program answers when it does not do as asked. */
type Refusal = { type: "refused"; why: string };

/** A reply but `refused`, which a request rejects with. */
export type Answered<Reply extends { type: string }> = Exclude<
  Reply,
  { type: "refused" }
>;

/** The program refused a request. Its message is the program's reason. */
export class RefusedError<Reply> extends Error {
  readonly reply: Reply;

  constructor(reply: Reply & Refusal) {
    super(reply.why);
    this.name = "RefusedError";
    this.reply = reply;
  }
}

/** The program, as an app asks it things. */
export type FramedClient<Request, Reply extends { type: string }> = {
  /**
   * Sends `request` and resolves with its reply, which must be of the
   * `wanted` type. Rejects with a {@link RefusedError} when the program
   * refuses, or with why it ended before it answered.
   */
  ask: <Type extends Answered<Reply>["type"]>(
    request: Request,
    wanted: Type,
  ) => Promise<Extract<Answered<Reply>, { type: Type }>>;
  /** As `ask`, taking any reply, and gives the request's `id` too. */
  send: (request: Request) => { id: number; reply: Promise<Answered<Reply>> };
  /**
   * Starts the program if it is not running, so its events arrive before the
   * app asks anything. A failed start fails the requests made with it.
   */
  start: () => void;
};

type Options<Reply, Event> = {
  /** What messages call the program, such as `The app host`. */
  name: string;
  /**
   * Hears each event: a message without an `id`. Without it an event is a
   * bad message.
   */
  onEvent: ((event: Event) => void) | undefined;
  parseEvent: (message: unknown) => Event;
  parseReply: (message: unknown) => Reply;
  spawn: Spawn;
};

/**
 * The program as a process the app spawns. It starts on the first request, and
 * again after it ends. A message the app cannot read, or a reply to nothing it
 * asked, stops it.
 */
export const framedClient = <
  Request extends object,
  Reply extends { type: string },
  Event,
>({
  name,
  onEvent,
  parseEvent,
  parseReply,
  spawn,
}: Options<Reply, Event>): FramedClient<Request, Reply> => {
  const pending = new Map<number, Pending<Reply>>();
  let running: Promise<Subprocess> | undefined;
  let lastId = 0;

  const ended = (why: Error) => {
    running = undefined;
    for (const waiting of pending.values()) {
      waiting.reject(why);
    }
    pending.clear();
  };

  const received = (message: unknown) => {
    if (isEvent(message)) {
      if (onEvent === undefined) {
        throw new Error(`${name} sent an event this app does not hear`);
      } else {
        onEvent(parseEvent(message));
      }
    } else {
      const { id } = idSchema.parse(message);
      const reply = parseReply(message);
      if (isRefusal(reply)) {
        settled(id).reject(new RefusedError(reply));
      } else {
        settled(id).resolve(reply as Answered<Reply>);
      }
    }
  };

  /** Takes the request `id` answers off the waiting list. */
  const settled = (id: number): Pending<Reply> => {
    const waiting = pending.get(id);
    if (waiting === undefined) {
      throw new Error(`${name} answered ${String(id)}, never asked`);
    } else {
      pending.delete(id);
      return waiting;
    }
  };

  const connected = (): Promise<Subprocess> => {
    if (running === undefined) {
      const starting = spawn().then((spawned) =>
        spawned.match({
          Err: (error) => {
            running = undefined;
            throw new Error(error.message);
          },
          Ok: (process) => {
            follow(name, process, received).then(ended, (error: unknown) => {
              ended(new Error(`${name} stopped`, { cause: error }));
            });
            return process;
          },
        }),
      );
      running = starting;
      return starting;
    } else {
      return running;
    }
  };

  const send = (request: Request) => {
    lastId += 1;
    const id = lastId;
    const reply = new Promise<Answered<Reply>>((resolve, reject) => {
      pending.set(id, { reject, resolve });
      connected().then(
        (process) => {
          process.write(encodeFrame({ ...request, id }));
        },
        (error: unknown) => {
          pending.delete(id);
          reject(error);
        },
      );
    });
    return { id, reply };
  };

  return {
    ask: async (request, wanted) => {
      const reply = await send(request).reply;
      if (isOfType(reply, wanted)) {
        return reply;
      } else {
        throw new Error(`${name} answered ${reply.type}, not ${wanted}`);
      }
    },
    send,
    start: () => {
      connected().catch(() => {
        /* reported by the requests */
      });
    },
  };
};

/** A request waiting for its reply. */
type Pending<Reply extends { type: string }> = {
  reject: (error: Error) => void;
  resolve: (reply: Answered<Reply>) => void;
};

/** The request a reply answers. */
const idSchema = z.object({ id: z.number() });

/** Whether `message` is an event: an object without an `id`. */
const isEvent = (message: unknown): boolean =>
  typeof message === "object" && message !== null && !("id" in message);

const isRefusal = <Reply extends { type: string }>(
  reply: Reply,
): reply is Reply & Refusal => reply.type === "refused";

const isOfType = <Reply extends { type: string }, Type extends Reply["type"]>(
  reply: Reply,
  type: Type,
): reply is Extract<Reply, { type: Type }> => reply.type === type;

/**
 * Hands each message `process` writes to `received` until it ends, and
 * resolves with why it ended. A message `received` throws on stops it.
 */
const follow = async (
  name: string,
  process: Subprocess,
  received: (message: unknown) => void,
): Promise<Error> => {
  const decode = frameDecoder();
  const [broken, stderr, exit] = await Promise.all([
    eachChunk(process.stdout, (chunk) => {
      for (const message of decode(chunk)) {
        received(message);
      }
    }).then(
      () => undefined,
      (error: unknown) => {
        process.kill();
        return new Error(`${name} sent a bad message`, { cause: error });
      },
    ),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  return broken ?? new Error(whyEnded(name, stderr, exit));
};

/** Why the host ended: what it said on stderr, or how it exited. */
const whyEnded = (
  name: string,
  stderr: string,
  exit: Result<Exit, SystemError>,
): string =>
  stderr.trim() === ""
    ? exit.match({
        Err: (error) => error.message,
        Ok: ({ code, signal }) =>
          signal === undefined
            ? `${name} exited with code ${String(code)}`
            : `${name} was killed by signal ${String(signal)}`,
      })
    : stderr.trim();

/** Calls `each` with every chunk `stream` reads, until it closes. */
const eachChunk = async (
  stream: ReadableStream<Uint8Array>,
  each: (chunk: Uint8Array) => void,
) => {
  const reader = stream.getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    each(read.value);
  }
};
