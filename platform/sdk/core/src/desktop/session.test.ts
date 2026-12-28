import { describe, expect, it } from "bun:test";
import { FakeDomicileHost } from "../fake-host";
import { desktop } from "./desktop";
import { watchAcrossLocks } from "./session";

describe("session", () => {
  it("reads nothing until the compositor says", () => {
    const { session } = desktop(new FakeDomicileHost().host);

    expect(session.idle).toBeUndefined();
    expect(session.locked).toBeUndefined();
  });

  it("reads whether the desk is idle and locked", () => {
    const fake = new FakeDomicileHost();
    fake.set({ idle: true, locked: false });
    const { session } = desktop(fake.host);

    expect(session.idle).toBe(true);
    expect(session.locked).toBe(false);
  });

  it("locks and unlocks", () => {
    const fake = new FakeDomicileHost();
    const { session } = desktop(fake.host);
    session.lock();
    session.unlock();
    session.unlock("hunter2");

    expect(fake.calls).toStrictEqual([
      ["lock"],
      ["unlockTyped"],
      ["unlock", "hunter2"],
    ]);
  });

  it("reads how much is typed at the lock, and whether it is being checked", () => {
    const fake = new FakeDomicileHost();
    const { session } = desktop(fake.host);
    const heard: [number, boolean][] = [];
    session.on("passphrasechange", () => {
      heard.push([session.passphraseLength, session.checkingPassphrase]);
    });
    expect(session.passphraseLength).toBe(0);
    expect(session.checkingPassphrase).toBe(false);

    fake.set({ passphraseLength: 7 });
    fake.set({ checkingPassphrase: true });

    expect(heard).toStrictEqual([
      [7, false],
      [7, true],
    ]);
  });

  it("watches for idle, holds and refusals through the compositor", () => {
    const fake = new FakeDomicileHost();
    const { session } = desktop(fake.host);
    const never = () => {
      /* never answered */
    };
    session.idleAfter(120).catch(never);
    session.idleBeforeBlanking(30).catch(never);
    session.idleHolds().catch(never);
    session.unlockRefusals().catch(never);

    expect(fake.calls).toStrictEqual([
      ["callSystem", 1, JSON.stringify({ call: "idle_after", seconds: 120 })],
      [
        "callSystem",
        2,
        JSON.stringify({ call: "idle_before_blanking", seconds: 30 }),
      ],
      ["callSystem", 3, JSON.stringify({ call: "idle_holds" })],
      ["callSystem", 4, JSON.stringify({ call: "unlock_refusals" })],
    ]);
  });

  it("says idle and lock changed apart", () => {
    const fake = new FakeDomicileHost();
    const { session } = desktop(fake.host);
    const heard: string[] = [];
    session.on("idlechange", () => {
      heard.push("idlechange");
    });
    session.on("lockchange", () => {
      heard.push("lockchange");
    });
    fake.set({ idle: true });
    fake.set({ locked: true });

    expect(heard).toStrictEqual(["idlechange", "lockchange"]);
  });
});

/** A watch that counts its starts and stops, and reports which run sent a value. */
const counted = () => {
  const runs = { started: 0, stopped: 0 };
  const start = (onValue: (value: number) => void) => {
    runs.started += 1;
    onValue(runs.started);
    return () => {
      runs.stopped += 1;
    };
  };
  return { runs, start };
};

describe(watchAcrossLocks, () => {
  it("watches again once the desktop unlocks", () => {
    const fake = new FakeDomicileHost();
    fake.set({ locked: false });
    const { runs, start } = counted();
    const heard: number[] = [];

    const stop = watchAcrossLocks(
      fake.domicile,
      start,
    )((value) => {
      heard.push(value);
    });
    fake.set({ locked: true });
    fake.set({ locked: true });
    expect(runs).toEqual({ started: 1, stopped: 0 });

    fake.set({ locked: false });
    expect(runs).toEqual({ started: 2, stopped: 1 });
    expect(heard).toEqual([1, 2]);

    stop();
    fake.set({ locked: true });
    fake.set({ locked: false });
    expect(runs).toEqual({ started: 2, stopped: 2 });
  });

  it("watches again when the page starts locked and then unlocks", () => {
    const fake = new FakeDomicileHost();
    fake.set({ locked: true });
    const { runs, start } = counted();

    watchAcrossLocks(fake.domicile, start)(() => undefined);
    fake.set({ locked: false });

    expect(runs).toEqual({ started: 2, stopped: 1 });
  });
});
