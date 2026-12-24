import { afterEach, beforeEach, describe, expect, it, jest } from "bun:test";

import { atMostEvery } from "./at-most-every";

describe(atMostEvery, () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const heard = () => {
    const values: number[] = [];
    const throttle = atMostEvery<number>(100, (value) => {
      values.push(value);
    });
    return { throttle, values };
  };

  it("hands on the first value at once", () => {
    const { throttle, values } = heard();

    throttle.hear(1);

    expect(values).toEqual([1]);
  });

  it("hands on only the last of those heard soon after, when the time is up", () => {
    const { throttle, values } = heard();

    throttle.hear(1);
    throttle.hear(2);
    throttle.hear(3);
    jest.advanceTimersByTime(99);
    expect(values).toEqual([1]);

    jest.advanceTimersByTime(1);
    expect(values).toEqual([1, 3]);
  });

  it("waits again after a value that waited", () => {
    const { throttle, values } = heard();
    throttle.hear(1);
    throttle.hear(2);
    jest.advanceTimersByTime(100);

    throttle.hear(3);
    expect(values).toEqual([1, 2]);

    jest.advanceTimersByTime(100);
    expect(values).toEqual([1, 2, 3]);
  });

  it("hands on a value at once again after a quiet time", () => {
    const { throttle, values } = heard();
    throttle.hear(1);
    jest.advanceTimersByTime(100);

    throttle.hear(2);

    expect(values).toEqual([1, 2]);
  });

  it("drops what waits once stopped", () => {
    const { throttle, values } = heard();
    throttle.hear(1);
    throttle.hear(2);

    throttle.stop();
    jest.advanceTimersByTime(1000);

    expect(values).toEqual([1]);
  });
});
