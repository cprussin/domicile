import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { watchHost } from "./watch-host";

/** Every state `fake` tells a watcher, and what stops it. */
const watching = (fake: FakeDesktop) => {
  const states: boolean[] = [];
  const { session } = fake.domicile;
  const stop = watchHost(
    (heard) => session.on("lockchange", heard),
    () => session.locked,
    (locked) => {
      states.push(locked);
    },
  );
  return { states, stop };
};

describe("watchHost", () => {
  it("tells what the host already said, then every change", () => {
    const fake = new FakeDesktop();
    fake.set({ session: { locked: true } });

    const { states } = watching(fake);
    fake.set({ session: { locked: false } });

    expect(states).toEqual([true, false]);
  });

  it("tells nothing until the host has said something", () => {
    const fake = new FakeDesktop();

    const { states } = watching(fake);

    expect(states).toEqual([]);
  });

  it("tells every watcher, not only the last one to start", () => {
    const fake = new FakeDesktop();

    const first = watching(fake);
    const second = watching(fake);
    fake.set({ session: { locked: true } });

    expect(first.states).toEqual([true]);
    expect(second.states).toEqual([true]);
  });

  it("stops telling when it is stopped", () => {
    const fake = new FakeDesktop();
    const { states, stop } = watching(fake);

    stop();
    fake.set({ session: { locked: true } });

    expect(states).toEqual([]);
  });
});
