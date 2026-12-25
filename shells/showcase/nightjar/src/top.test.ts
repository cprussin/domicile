import { describe, expect, it } from "bun:test";

import { cpuUse, memoryUse, networkRate, processUse, upFor } from "./top";

describe("cpuUse", () => {
  it("is the share of the time since the last reading that was not idle", () => {
    const before = "cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 1 1 1 1\n";
    const after = "cpu  150 0 150 900 0 0 0 0 0 0\n";
    expect(cpuUse(before, after)).toBe(50);
    expect(cpuUse(after, after)).toBe(0);
  });
});

describe("memoryUse", () => {
  it("reads memory and swap", () => {
    const text =
      "MemTotal: 1000 kB\nMemFree: 1 kB\nMemAvailable: 600 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n";
    expect(memoryUse(text)).toEqual({ memory: 40, swap: 0 });
  });
});

describe("networkRate", () => {
  it("adds up every device but the loopback, a second", () => {
    const at = (down: number, up: number) =>
      `h\nh\n    lo: 9999 0 0 0 0 0 0 0 9999 0\n  eth0: ${down} 0 0 0 0 0 0 0 ${up} 0\n`;
    expect(networkRate(at(0, 0), at(4096, 2048), 2)).toEqual({
      down: 2048,
      up: 1024,
    });
  });
});

describe("processUse", () => {
  it("reads a program whose name has spaces and brackets", () => {
    const at = (ticks: number) =>
      `7 (my (odd) app) S 1 7 7 0 -1 0 0 0 0 0 ${ticks} 0 0 0 20 0 1 0 5 0 2560 0`;
    expect(processUse(at(0), at(100), 2)).toEqual({
      cpu: 50,
      megabytes: 10,
      name: "my (odd) app",
    });
  });
});

describe("upFor", () => {
  it("is the two largest units", () => {
    expect(upFor("529200.12 1000.00")).toBe("6d 3h");
    expect(upFor("3725.5 1.0")).toBe("1h 2m");
  });
});
