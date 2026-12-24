import { afterEach, beforeEach, expect, jest, test } from "bun:test";

import { poll } from "./poll";

const PERIOD = 1000;

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

/** A browser tab, shown or hidden, and how often `poll` read in it. */
const openTab = (hidden = false) => {
  const tab = Object.assign(new EventTarget(), { hidden });
  const read = jest.fn();
  const stop = poll(read, PERIOD, tab);
  const show = (shown: boolean) => {
    tab.hidden = !shown;
    tab.dispatchEvent(new Event("visibilitychange"));
  };
  return { read, show, stop };
};

test("reads now and once a period while the tab shows", () => {
  const { read } = openTab();
  expect(read).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(2 * PERIOD);
  expect(read).toHaveBeenCalledTimes(3);
});

test("switching away and back within the period doesn't read again", () => {
  const { read, show } = openTab();
  for (let i = 0; i < 5; i++) {
    show(false);
    show(true);
  }
  expect(read).toHaveBeenCalledTimes(1);
});

test("a hidden tab waits, and reads when it shows again", () => {
  const { read, show } = openTab();
  show(false);
  jest.advanceTimersByTime(3 * PERIOD);
  expect(read).toHaveBeenCalledTimes(1);
  show(true);
  expect(read).toHaveBeenCalledTimes(2);
});

test("stops reading once stopped", () => {
  const { read, show, stop } = openTab();
  stop();
  jest.advanceTimersByTime(PERIOD);
  show(true);
  expect(read).toHaveBeenCalledTimes(1);
});
