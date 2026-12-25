import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import type { Notification } from "@domicile-desktop/sdk/notification";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, render } from "@testing-library/react";

import type { Notices } from "./notices";
import { useNotices } from "./notices";

const notice = (fields: Partial<Notification>): Notification => ({
  actions: [],
  appName: "Mail",
  body: "",
  browserWindow: undefined,
  clickable: false,
  icon: undefined,
  id: 1,
  summary: "Hello",
  time: 1000,
  timeoutMs: undefined,
  urgency: "normal",
  ...fields,
});

const shell = (listed: readonly Notification[]) => {
  const fake = new FakeDesktop();
  fake.set({ notifications: { list: listed } });
  const seen: Notices[] = [];
  const Shell = () => {
    seen.push(useNotices());
    return undefined;
  };
  render(
    <FakeDomicile fake={fake}>
      <Shell />
    </FakeDomicile>,
  );
  return {
    fake,
    list: (next: readonly Notification[]) => {
      act(() => {
        fake.set({ notifications: { list: next } });
      });
    },
    seen: (): Notices => {
      const last = seen.at(-1);
      if (last === undefined) {
        throw new Error("never rendered");
      } else {
        return last;
      }
    },
  };
};

const ids = (list: readonly Notification[]) => list.map(({ id }) => id);

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

const wait = (ms: number) => {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
};

describe("useNotices", () => {
  it("pops up what arrives, not what was there, and keeps both", () => {
    const { list, seen } = shell([notice({ id: 1 })]);
    expect(ids(seen().popped)).toEqual([]);
    list([notice({ id: 1 }), notice({ id: 2 })]);
    expect(ids(seen().popped)).toEqual([2]);
    expect(ids(seen().all)).toEqual([1, 2]);
  });

  it("puts one away after a while, and keeps an urgent one up", () => {
    const { list, seen } = shell([]);
    list([
      notice({ id: 1 }),
      notice({ id: 2, urgency: "critical" }),
      notice({ id: 3, timeoutMs: 0 }),
      notice({ id: 4, timeoutMs: 1000 }),
    ]);
    wait(1000);
    expect(ids(seen().popped)).toEqual([1, 2, 3]);
    wait(6000);
    expect(ids(seen().popped)).toEqual([2, 3]);
  });

  it("pops one up again when its app replaces it", () => {
    const { list, seen } = shell([]);
    list([notice({ id: 1 })]);
    wait(7000);
    expect(ids(seen().popped)).toEqual([]);
    list([notice({ id: 1, time: 2000 })]);
    expect(ids(seen().popped)).toEqual([1]);
  });

  it("puts one away for the user without clearing it", () => {
    const { list, seen } = shell([]);
    list([notice({ id: 1 })]);
    act(() => {
      seen().putAway(1);
    });
    expect(ids(seen().popped)).toEqual([]);
    expect(ids(seen().all)).toEqual([1]);
  });
});
