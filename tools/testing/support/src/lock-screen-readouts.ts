// The system libraries' recorded requests, a lock screen's and the rest, and a
// host that records what a library sends, so each library's tests check it
// sends exactly its lines.
// See platform/core/protocol/wire/README.md.

import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const WIRE = path.join(
  import.meta.dir,
  "../../../../platform/core/protocol/wire",
);

/** Calls that end or quiet something already running. */
const STOPS: readonly string[] = ["unwatch", "kill", "close_stdin"];

/** What a lock screen's `library` sends, such as `"system-battery"`. */
export const lockScreenReadouts = (library: string): unknown[] =>
  recorded("lock-screen-readouts.jsonl", library);

/** What `library` sends only on an unlocked desktop. */
export const unlockedCalls = (library: string): unknown[] =>
  recorded("system-parts.jsonl", library);

/** A call as a library makes it, or as `platform/core/protocol/wire/` has it. */
type Call = {
  readonly argv?: readonly string[] | undefined;
  readonly body?: string | readonly unknown[] | undefined;
  readonly env?: Readonly<Record<string, string>> | undefined;
  readonly interface?: string | undefined;
  readonly member?: string | undefined;
  readonly sender?: string | undefined;
};

/**
 * Throws for a call `library` has no record of, whatever names and values it is
 * given. The stand-ins in a library's tests pass it each call they get, so one
 * that no part lists, which the compositor would refuse, fails a test.
 */
export const onlyRecorded = (library: string): ((call: Call) => void) => {
  const known = [
    ...lockScreenReadouts(library),
    ...unlockedCalls(library),
  ] as Call[];
  return (call) => {
    if (!known.some((one) => isSameKind(one, call))) {
      throw new Error(
        `${library} sends ${JSON.stringify(call)}, which platform/core/protocol/wire/ has no record of`,
      );
    }
  };
};

/** Whether `call` does what `known`, a recorded one, does. */
const isSameKind = (known: Call, call: Call): boolean => {
  if (known.argv === undefined || call.argv === undefined) {
    return known.argv === call.argv && kindOf(known) === kindOf(call);
  } else {
    const { argv } = call;
    const name = known.argv.findIndex((word) => !VERB.test(word));
    const verbs = name === -1 ? known.argv : known.argv.slice(0, name);
    return (
      argv.length === known.argv.length &&
      verbs.every((word, at) => word === argv[at]) &&
      Bun.deepEquals(known.env ?? {}, call.env ?? {})
    );
  }
};

/** A program, an option or a command, which come before any name or value. */
const VERB = /^[a-z-]+$/u;

/** What a D-Bus call or match is for, without the object's path. */
const kindOf = ({ body, interface: on, member, sender }: Call): string => {
  const given: unknown = typeof body === "string" ? JSON.parse(body) : body;
  // Which interface it reads, and which property it sets.
  const property =
    on === "org.freedesktop.DBus.Properties" && Array.isArray(given)
      ? given.slice(0, 2)
      : [];
  return JSON.stringify([sender, on, member, ...property]);
};

const recorded = (file: string, library: string): unknown[] =>
  readFileSync(path.join(WIRE, file), "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => readoutSchema.parse(JSON.parse(line)))
    .filter((readout) => readout.library === library)
    .map((readout) => readout.request);

/**
 * A `SystemHost` that keeps each call sent, parsed, in `sent`. Calls that only
 * stop something are left out: a locked desktop runs those anyway.
 *
 * A spawn starts and exits with code 1, a D-Bus match starts, a D-Bus call
 * answers with its body in `answers`, by its path and member as in
 * `"/org/bluez/hci0 StartDiscovery"`, and anything else fails, so a library
 * goes on to its next call.
 */
export const recordingHost = (
  answers: Readonly<Record<string, readonly unknown[]>> = {},
) => {
  const sent: unknown[] = [];
  /** The matches started, by the member each names. */
  const matches = new Map<string | undefined, number>();
  const listeners: ((event: MessageEvent<string>) => void)[] = [];
  const tell = (message: object) => {
    for (const listener of listeners) {
      listener(new MessageEvent("system", { data: JSON.stringify(message) }));
    }
  };
  const host = {
    addEventListener: (
      _type: "system",
      listener: (event: MessageEvent<string>) => void,
    ) => {
      listeners.push(listener);
    },
    callSystem: (id: number, line: string) => {
      const request = callSchema.parse(JSON.parse(line));
      if (!STOPS.includes(request.call)) {
        sent.push(request);
        queueMicrotask(() => {
          const body = answers[`${request.path} ${request.member}`];
          if (request.call === "dbus_call" && body !== undefined) {
            tell({
              id,
              reply: {
                body: JSON.stringify(body),
                kind: "returned",
                signature: "",
              },
              type: "system_reply",
            });
          } else {
            if (request.call === "dbus_match") {
              matches.set(request.member, id);
            }
            answer(tell, id, request.call);
          }
        });
      }
    },
    removeEventListener: () => undefined,
  };
  /** Sends a signal to the match that names `member`. */
  const signal = (member: string, body: readonly unknown[]) => {
    tell({
      event: {
        body: JSON.stringify(body),
        interface: "",
        kind: "signal",
        member,
        path: "/",
        sender: ":1.7",
        signature: "",
      },
      id: matches.get(member),
      type: "system_event",
    });
  };
  return { host, sent, signal };
};

const readoutSchema = z.object({
  library: z.string(),
  request: z.looseObject({ call: z.string() }),
});

const callSchema = z.looseObject({
  call: z.string(),
  member: z.string().optional(),
  path: z.string().optional(),
});

const answer = (
  tell: (message: object) => void,
  id: number,
  call: string,
): void => {
  switch (call) {
    case "spawn": {
      tell({ id, reply: { kind: "started" }, type: "system_reply" });
      tell({
        end: { code: 1, kind: "exited", signal: null },
        id,
        type: "system_end",
      });
      break;
    }
    case "dbus_match": {
      tell({ id, reply: { kind: "started" }, type: "system_reply" });
      break;
    }
    default: {
      tell({
        id,
        reply: {
          error: { kind: "other", message: "recorded" },
          kind: "failed",
        },
        type: "system_reply",
      });
    }
  }
};
