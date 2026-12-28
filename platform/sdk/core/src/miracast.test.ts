import { describe, expect, it } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import {
  lockScreenReadouts,
  onlyRecorded,
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import type { CastTarget, ResumedCast, Sending } from "./cast";
import { CastMode } from "./cast";
import { appDesktop } from "./desktop/app-desktop";
import { FakeDomicileHost } from "./fake-host";
import { miracastCast } from "./miracast";
import type {
  DbusBody,
  DbusCall,
  DbusMatch,
  DbusSignal,
  Listened,
  Listening,
  SystemError,
} from "./system";
import { Listened as Heard, SystemErrorKind } from "./system";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const TV: CastTarget = {
  id: "p2p:/peer/1",
  mode: { height: 1080, refreshMhz: 30_000, width: 1920 },
  name: "Fire TV",
  unreachable: undefined,
};

const LOCKED: SystemError = {
  kind: SystemErrorKind.Locked,
  message: "the desktop is locked",
};

const checkRecorded = onlyRecorded("miracast");

/**
 * The service on the session bus, whose signals the test sends. The desktop
 * refuses to reach it while `host` is locked.
 */
class FakeService {
  readonly host = new FakeDomicileHost();
  readonly session = this.host.domicile.session;
  calls: DbusCall[] = [];
  sinks: [string, string][] = [];
  castReply: Result<DbusBody, SystemError> = Ok({
    body: ["cast-0"],
    signature: "s",
  });
  missing = false;
  /** The casts running: each one's id, and its TV's id and name. */
  running: [string, string, string][] = [];
  /** Holds back each answer to `Sinks` until its turn, when given. */
  answers: PromiseWithResolvers<undefined>[] = [];
  readonly listeners = new Map<
    string,
    Set<ReadableStreamDefaultController<Listened<DbusSignal>>>
  >();

  readonly dbus = {
    call: (call: DbusCall): Promise<Result<DbusBody, SystemError>> => {
      checkRecorded(call);
      this.calls.push(call);
      if (this.session.locked === true) {
        return Promise.resolve(Err(LOCKED));
      } else if (this.missing) {
        return Promise.resolve(
          Err({
            kind: SystemErrorKind.Dbus,
            message:
              "org.freedesktop.DBus.Error.ServiceUnknown: The name com.domicile_desktop.Miracast was not provided",
          }),
        );
      }
      switch (call.member) {
        case "Sinks":
          return this.answer(this.sinks);
        case "Casts":
          return Promise.resolve(
            Ok({ body: [this.running], signature: "a(sss)" }),
          );
        case "Cast":
          return Promise.resolve(this.castReply);
        default:
          return Promise.resolve(Ok({ body: [], signature: "" }));
      }
    },
    match: (
      match: DbusMatch,
    ): Promise<Result<Listening<Listened<DbusSignal>>, SystemError>> => {
      checkRecorded(match);
      return Promise.resolve(
        this.session.locked === true ? Err(LOCKED) : Ok(this.#listen(match)),
      );
    },
  };

  #listen(match: DbusMatch): Listening<Listened<DbusSignal>> {
    const member = match.member ?? "";
    const held = this.listeners.get(member) ?? new Set();
    this.listeners.set(member, held);
    const state: {
      controller?: ReadableStreamDefaultController<Listened<DbusSignal>>;
    } = {};
    const items = new ReadableStream<Listened<DbusSignal>>({
      start: (controller) => {
        state.controller = controller;
        held.add(controller);
      },
    });
    return {
      ended: Promise.resolve(Ok("stopped" as const)),
      items,
      stop: () => {
        if (state.controller !== undefined && held.delete(state.controller)) {
          state.controller.close();
        }
      },
    };
  }

  /** Says the compositor restarted under every match of `member`. */
  miss(member: string) {
    for (const controller of this.listeners.get(member) ?? []) {
      controller.enqueue(Heard.Missed());
    }
  }

  async answer(
    sinks: [string, string][],
  ): Promise<Result<DbusBody, SystemError>> {
    await this.answers.shift()?.promise;
    return Ok({ body: [sinks], signature: "a(ss)" });
  }

  emit(member: string, body: unknown[]) {
    for (const controller of this.listeners.get(member) ?? []) {
      controller.enqueue(
        Heard.Heard({
          body,
          interface: "com.domicile_desktop.Miracast1",
          member,
          path: "/com/domicile_desktop/Miracast",
          sender: ":1.2",
          signature: "",
        }),
      );
    }
  }
}

const LOUD = { silent: false };
const SERVICE = "com.domicile_desktop.Miracast";

/** The lists `watchTargets` reports, read one at a time. */
const lists = (service: FakeService) => {
  const reader = new ReadableStream<readonly CastTarget[]>({
    start: (controller) => {
      miracastCast(service).watchTargets((targets) => {
        controller.enqueue(targets);
      });
    },
  }).getReader();
  return async () => (await reader.read()).value;
};

describe("miracastCast", () => {
  it("lists the service's TVs, at 1080p30, as they change", async () => {
    const service = new FakeService();
    const heard: (readonly CastTarget[])[] = [];
    miracastCast(service).watchTargets((targets) => {
      heard.push(targets);
    });
    await settle();
    service.sinks = [["p2p:/peer/1", "Fire TV"]];
    service.emit("SinksChanged", []);
    await settle();

    expect(heard).toEqual([[], [TV]]);
  });

  it("asks again when the service stops, which starts it, and when it is back", async () => {
    const service = new FakeService();
    service.sinks = [["p2p:/peer/1", "Fire TV"]];
    const heard: (readonly CastTarget[])[] = [];
    const stop = miracastCast(service).watchTargets((targets) => {
      heard.push(targets);
    });
    await settle();
    service.sinks = [];
    service.emit("NameOwnerChanged", [
      "com.domicile_desktop.Miracast",
      ":1.2",
      "",
    ]);
    await settle();
    service.emit("NameOwnerChanged", ["org.example.Other", "", ":1.3"]);
    await settle();
    service.sinks = [["p2p:/peer/1", "Fire TV"]];
    service.emit("NameOwnerChanged", [
      "com.domicile_desktop.Miracast",
      "",
      ":1.4",
    ]);
    await settle();
    stop();

    expect(heard).toEqual([[TV], [], [TV]]);
    expect(service.listeners.get("NameOwnerChanged")?.size).toBe(0);
  });

  it("drops an answer that comes after a later one", async () => {
    const service = new FakeService();
    const heard: (readonly CastTarget[])[] = [];
    miracastCast(service).watchTargets((targets) => {
      heard.push(targets);
    });
    await settle();
    const slow = Promise.withResolvers<undefined>();
    const quick = Promise.withResolvers<undefined>();
    service.answers = [slow, quick];
    service.emit("SinksChanged", []);
    await settle();
    service.sinks = [["p2p:/peer/1", "Fire TV"]];
    service.emit("SinksChanged", []);
    quick.resolve(undefined);
    await settle();
    slow.resolve(undefined);
    await settle();

    expect(heard).toEqual([[], [TV]]);
  });

  it("is one backend per desktop, whose listeners share one watch", async () => {
    const service = new FakeService();
    service.sinks = [["p2p:/peer/1", "Fire TV"]];
    const heard: (readonly CastTarget[])[] = [];
    miracastCast(service).watchTargets(() => undefined);
    await settle();
    miracastCast(service).watchTargets((targets) => {
      heard.push(targets);
    });

    expect(miracastCast(service)).toBe(miracastCast(service));
    expect(service.calls.map(({ member }) => member)).toEqual(["Sinks"]);
    expect(heard).toEqual([[TV]]);
  });

  it("lists the TVs once a desktop the page started locked on unlocks", async () => {
    const service = new FakeService();
    service.sinks = [["p2p:/peer/1", "Fire TV"]];
    service.host.set({ locked: true });
    const next = lists(service);
    expect(await next()).toEqual([]);

    service.host.set({ locked: false });

    expect(await next()).toEqual([TV]);
  });

  it("lists the TVs again on unlock when they changed while locked", async () => {
    const service = new FakeService();
    service.sinks = [["p2p:/peer/1", "Fire TV"]];
    const next = lists(service);
    expect(await next()).toEqual([TV]);
    service.host.set({ locked: true });
    service.emit("SinksChanged", []);
    expect(await next()).toEqual([]);

    service.host.set({ locked: false });

    expect(await next()).toEqual([TV]);
  });

  it("lists nothing where the service is not installed", async () => {
    const service = new FakeService();
    service.missing = true;
    const heard: (readonly CastTarget[])[] = [];
    miracastCast(service).watchTargets((targets) => {
      heard.push(targets);
    });
    await settle();

    expect(heard).toEqual([[]]);
  });

  it("refuses a silent cast: the service always sends the desk's sound", async () => {
    const service = new FakeService();

    expect(
      await miracastCast(service).send("p2p:/peer/1", { silent: true }),
    ).toStrictEqual(
      Err("A Miracast TV plays the desk's sound: it cannot cast silently"),
    );
    expect(service.calls).toEqual([]);
  });

  it("casts once the TV plays, and stops it", async () => {
    const service = new FakeService();
    const sending = miracastCast(service).send("p2p:/peer/1", LOUD);
    await settle();
    service.emit("Started", ["cast-0"]);
    const sent = await sending;
    sent.match({
      Err: () => undefined,
      Ok: ({ stop }) => {
        stop();
      },
    });

    expect(sent.isOk()).toBe(true);
    expect(service.calls.map(({ member, body }) => [member, body])).toEqual([
      ["Cast", ["p2p:/peer/1"]],
      ["Stop", ["cast-0"]],
    ]);
  });

  it("says why a cast never played", async () => {
    const service = new FakeService();
    const sending = miracastCast(service).send("p2p:/peer/1", LOUD);
    await settle();
    service.emit("Ended", ["cast-0", "the TV didn't accept the connection"]);

    expect(await sending).toStrictEqual(
      Err("the TV didn't accept the connection"),
    );
  });

  it("ends when the service says the cast ended", async () => {
    const service = new FakeService();
    const sending = miracastCast(service).send("p2p:/peer/1", LOUD);
    await settle();
    service.emit("Started", ["cast-0"]);
    const heard: string[] = [];
    (await sending).match({
      Err: () => undefined,
      Ok: (sent: Sending) => {
        void sent.ended.then(() => {
          heard.push("ended");
        });
      },
    });
    service.emit("Ended", ["cast-1", ""]);
    await settle();
    expect(heard).toEqual([]);

    service.emit("Ended", ["cast-0", ""]);
    await settle();
    expect(heard).toEqual(["ended"]);
  });

  it("resumes the cast a page before this one started, and stops it", async () => {
    const service = new FakeService();
    service.running = [["cast-0", "p2p:/peer/1", "Fire TV"]];
    service.host.set({ locked: true });
    const resumed: ResumedCast[] = [];
    miracastCast(service).resume?.((cast) => {
      resumed.push(cast);
    });
    await settle();
    expect(resumed).toEqual([]);

    service.host.set({ locked: false });
    await settle();
    expect(resumed).toMatchObject([
      { mode: CastMode.Pick, silent: false, target: TV },
    ]);
    resumed[0]?.sending.stop();
    service.emit("Ended", ["cast-0", ""]);
    await resumed[0]?.sending.ended;
    expect(service.calls.at(-1)).toMatchObject({
      body: ["cast-0"],
      member: "Stop",
    });

    // This page's casts are its own from then on.
    service.host.set({ locked: true });
    service.host.set({ locked: false });
    await settle();
    expect(resumed).toHaveLength(1);
  });

  it("ends a cast whose service stopped", async () => {
    const service = new FakeService();
    const sending = miracastCast(service).send("p2p:/peer/1", LOUD);
    await settle();
    service.emit("NameOwnerChanged", [SERVICE, "", ":1.5"]);
    service.emit("Started", ["cast-0"]);
    const heard: string[] = [];
    (await sending).match({
      Err: () => undefined,
      Ok: (sent: Sending) => {
        void sent.ended.then(() => {
          heard.push("ended");
        });
      },
    });
    service.emit("NameOwnerChanged", ["org.example.Other", ":1.3", ""]);
    await settle();
    expect(heard).toEqual([]);

    service.emit("NameOwnerChanged", [SERVICE, ":1.5", ""]);
    await settle();
    expect(heard).toEqual(["ended"]);
    expect(
      ["Started", "Ended", "NameOwnerChanged"].map(
        (member) => service.listeners.get(member)?.size,
      ),
    ).toEqual([0, 0, 0]);
  });

  it("says the service stopped before a cast played", async () => {
    const service = new FakeService();
    const sending = miracastCast(service).send("p2p:/peer/1", LOUD);
    await settle();

    service.emit("NameOwnerChanged", [SERVICE, ":1.5", ""]);

    expect(
      await Promise.race([sending, settle().then(() => "still pending")]),
    ).toStrictEqual(Err("The Miracast service stopped"));
  });

  it("ends and stops a cast whose compositor restarted", async () => {
    const service = new FakeService();
    const sending = miracastCast(service).send("p2p:/peer/1", LOUD);
    await settle();
    service.emit("Started", ["cast-0"]);
    const ended = (await sending).match({
      Err: (why) => Promise.reject(new Error(why)),
      Ok: (sent) => sent.ended,
    });

    service.miss("Ended");
    await ended;

    expect(service.calls.map(({ member, body }) => [member, body])).toEqual([
      ["Cast", ["p2p:/peer/1"]],
      ["Stop", ["cast-0"]],
    ]);
  });

  it("says Miracast is missing when the service is not installed", async () => {
    const service = new FakeService();
    service.missing = true;

    expect(await miracastCast(service).send("p2p:/peer/1", LOUD)).toStrictEqual(
      Err("Miracast isn't available on this computer"),
    );
  });

  it("says why the service refused, without the error's name", async () => {
    const service = new FakeService();
    service.castReply = Err({
      kind: SystemErrorKind.Dbus,
      message: "org.freedesktop.DBus.Error.InvalidArgs: the TV is gone",
    });

    expect(await miracastCast(service).send("p2p:/peer/1", LOUD)).toStrictEqual(
      Err("the TV is gone"),
    );
  });
});

describe("the Miracast backend", () => {
  it("sends only the recorded calls", async () => {
    const path = "/com/domicile_desktop/Miracast";
    const { host, sent, signal } = recordingHost({
      [`${path} Cast`]: ["cast-1"],
      [`${path} Casts`]: [[]],
      [`${path} Sinks`]: [[["p2p:/peer/1", "Living room"]]],
      [`${path} Stop`]: [],
    });
    const cast = miracastCast({
      ...appDesktop(host),
      session: { locked: false, on: () => () => undefined },
    });
    const { promise, resolve } = Promise.withResolvers<void>();
    const stop = cast.watchTargets(() => {
      resolve();
    });
    await promise;
    stop();
    const sending = cast.send("p2p:/peer/1", LOUD);
    while (!sent.some((call) => JSON.stringify(call).includes('"Cast"'))) {
      await Promise.resolve();
    }
    signal("Started", ["cast-1"]);
    (await sending).match({
      Err: (why) => {
        throw new Error(why);
      },
      Ok: ({ stop: end }) => {
        end();
      },
    });
    cast.resume?.(() => undefined);

    // Whether the service came or went is heard right after its TVs' changes,
    // and after the cast's.
    const names = lockScreenReadouts("miracast");
    const calls = unlockedCalls("miracast");
    expect(sent).toEqual([
      ...calls.slice(0, 1),
      ...names,
      ...calls.slice(1, 4),
      ...names,
      ...calls.slice(4),
    ]);
  });
});
