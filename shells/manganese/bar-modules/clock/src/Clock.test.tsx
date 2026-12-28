import { describe, expect, it, jest } from "bun:test";
import { act, render, screen } from "@testing-library/react";

import { css } from "../styled-system/css";
import { Clock } from "./Clock";
import { ClockOptionsContext } from "./clock-options";

describe("Clock", () => {
  it("shows the reading of the time it is handed", () => {
    render(<Clock now={() => new Date(2026, 8, 16, 20, 53, 40)} />);

    expect(shown()).toBe("Wednesday 2026-09-16 20:53:40");
  });

  it("reads its format from ClockOptionsContext", () => {
    render(
      <ClockOptionsContext value={{ format: "12h", seconds: false }}>
        <Clock now={() => new Date(2026, 8, 16, 20, 53, 40)} />
      </ClockOptionsContext>,
    );

    expect(screen.getByText("Wednesday 2026-09-16 08:53 PM")).toBeVisible();
  });

  it("ticks every second", () => {
    jest.useFakeTimers();
    const readings = [
      new Date(2026, 8, 16, 20, 53, 40),
      new Date(2026, 8, 16, 20, 53, 41),
    ];
    render(
      <Clock
        now={() => readings.shift() ?? new Date(2026, 8, 16, 20, 53, 41)}
      />,
    );

    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(shown()).toBe("Wednesday 2026-09-16 20:53:41");
    jest.useRealTimers();
  });

  // Laying the page out each second also makes the engine look up again what
  // is under the pointer, on a desktop nobody is using.
  it("changes the seconds without changing any text", () => {
    jest.useFakeTimers();
    const time = { now: new Date(2026, 8, 16, 20, 53, 40) };
    const { container } = render(<Clock now={() => time.now} />);
    const text = container.textContent;

    time.now = new Date(2026, 8, 16, 20, 53, 41);
    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(shown()).toBe("Wednesday 2026-09-16 20:53:41");
    expect(container.textContent).toBe(text);
    jest.useRealTimers();
  });

  it("hides every digit but the seconds' own", () => {
    render(<Clock now={() => new Date(2026, 8, 16, 20, 53, 40)} />);

    for (const digit of document.querySelectorAll("[data-shown]")) {
      expect(digit.className).toContain(
        css({ "&[data-shown=false]": { visibility: "hidden" } }),
      );
    }
  });

  it("without seconds, changes on the minute and reads the clock seldom", () => {
    jest.useFakeTimers();
    let time = new Date(2026, 8, 16, 20, 53, 40);
    let reads = 0;
    render(
      <ClockOptionsContext value={{ format: "24h", seconds: false }}>
        <Clock
          now={() => {
            reads += 1;
            return time;
          }}
        />
      </ClockOptionsContext>,
    );

    act(() => {
      jest.advanceTimersByTime(15_000);
    });
    expect(screen.getByText("Wednesday 2026-09-16 20:53")).toBeVisible();

    time = new Date(2026, 8, 16, 20, 54, 0);
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(screen.getByText("Wednesday 2026-09-16 20:54")).toBeVisible();
    // Every 5 s at most, not every second.
    expect(reads).toBeLessThanOrEqual(6);
    jest.useRealTimers();
  });

  it("catches up within seconds when the clock jumps, as after a sleep", () => {
    jest.useFakeTimers();
    let time = new Date(2026, 8, 16, 20, 53, 40);
    render(
      <ClockOptionsContext value={{ format: "24h", seconds: false }}>
        <Clock now={() => time} />
      </ClockOptionsContext>,
    );

    time = new Date(2026, 8, 16, 23, 10, 2);
    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(screen.getByText("Wednesday 2026-09-16 23:10")).toBeVisible();
    jest.useRealTimers();
  });
});

/** The clock's text without its hidden digits. */
const shown = (): string => {
  const clock = document.querySelector("time")?.cloneNode(true);
  if (!(clock instanceof HTMLElement)) {
    throw new TypeError("no clock");
  }
  for (const hidden of clock.querySelectorAll("[data-shown=false]")) {
    hidden.remove();
  }
  return clock.textContent;
};
