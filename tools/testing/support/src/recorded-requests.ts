// Fakes that record each request they get, then answer it: a service, and the
// host an app module's `main` is handed.

import { z } from "zod";

/** A request as a test sees it: its name and what it named. */
export type Asked = [string, ...unknown[]];

/**
 * Records each request `ask` gets in `asked`, in order, and answers it with
 * `answer`.
 */
export const recordedRequests = <Answer>(answer: (asked: Asked) => Answer) => {
  const asked: Asked[] = [];
  const ask = (request: Asked): Promise<Answer> => {
    asked.push(request);
    return Promise.resolve(answer(request));
  };
  return { ask, asked };
};

/**
 * A bus's `NameOwnerChanged`, for a fake bus to answer that match with: a
 * watch hears its service stop and start through `change`. `heard` makes a
 * signal what the match hands over.
 */
export const nameOwners = <Heard>(
  heard: (signal: {
    body: unknown[];
    interface: string;
    member: string;
    path: string;
    sender: string;
    signature: string;
  }) => Heard,
) => {
  const { promise: started, resolve } =
    Promise.withResolvers<ReadableStreamDefaultController<Heard>>();
  const stopped = Promise.withResolvers<void>();
  const items = { canceled: false };
  Promise.all([started, stopped.promise]).then(
    ([controller]) => {
      // A canceled stream is closed already, and closing it throws.
      if (!items.canceled) {
        controller.close();
      }
    },
    () => undefined,
  );
  return {
    /** Gives `name` to `owner`, or to nobody for `""`. */
    change: async (name: string, owner: string) => {
      (await started).enqueue(
        heard({
          body: [name, "", owner],
          interface: "org.freedesktop.DBus",
          member: "NameOwnerChanged",
          path: "/org/freedesktop/DBus",
          sender: "org.freedesktop.DBus",
          signature: "sss",
        }),
      );
    },
    /** Whether `match` asks for it. */
    is: (match: { member?: string }) => match.member === "NameOwnerChanged",
    listening: {
      ended: new Promise<never>(() => undefined),
      items: new ReadableStream<Heard>({
        cancel: () => {
          items.canceled = true;
        },
        start: resolve,
      }),
      stop: () => {
        stopped.resolve();
      },
    },
  };
};

/** The accent the config sets on {@link styledAppHost}'s desktop. */
export const SERVED_ACCENT = "#3584e4";

/** The color the shell's theme gives the background there. */
export const SERVED_BACKGROUND = "#102030";

/**
 * A `DomicileAppHost` on a desktop whose config sets an accent, high contrast,
 * reduced motion and a theme. It keeps each call sent, parsed, in `calls`, and
 * answers the Settings portal's `ReadAll`, and nothing else.
 */
export const styledAppHost = () => {
  const calls: unknown[] = [];
  const listeners: ((event: MessageEvent<string>) => void)[] = [];
  const host = {
    addEventListener: (
      _type: "system",
      listener: (event: MessageEvent<string>) => void,
    ) => {
      listeners.push(listener);
    },
    callSystem: (id: number, line: string) => {
      const request = requestSchema.parse(JSON.parse(line));
      calls.push(request);
      if (request.member === "ReadAll") {
        const data = JSON.stringify({ id, reply: READ, type: "system_reply" });
        queueMicrotask(() => {
          for (const listener of listeners) {
            listener(new MessageEvent("system", { data }));
          }
        });
      }
    },
    removeEventListener: () => undefined,
  };
  return { calls, host };
};

const requestSchema = z.looseObject({ member: z.string().optional() });

/** The portal's answer to `ReadAll`. */
const READ = {
  body: JSON.stringify([
    {
      "com.domicile_desktop.appearance": {
        "theme-overrides": {
          signature: "s",
          value: JSON.stringify({
            colors: { background: SERVED_BACKGROUND, chrome: "#000000" },
          }),
        },
      },
      "org.freedesktop.appearance": {
        "accent-color": {
          signature: "(ddd)",
          value: [0x35 / 255, 0x84 / 255, 0xe4 / 255],
        },
        contrast: { signature: "u", value: 1 },
        "reduced-motion": { signature: "u", value: 1 },
      },
    },
  ]),
  kind: "returned",
  signature: "a{sa{sv}}",
};
