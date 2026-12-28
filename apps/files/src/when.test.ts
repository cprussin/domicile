import { describe, expect, it } from "bun:test";

import { when } from "./when";

const NOW = new Date(2026, 11, 22, 21, 30).getTime();
const at = (...date: [number, number, number, number, number]) =>
  when(new Date(...date).getTime(), NOW, "en-US");

describe(when, () => {
  it("says the time today and yesterday", () => {
    expect(at(2026, 11, 22, 9, 5)).toBe("Today, 9:05 AM");
    expect(at(2026, 11, 21, 23, 59)).toBe("Yesterday, 11:59 PM");
  });

  it("says the day before that, with the year of another year", () => {
    expect(at(2026, 11, 20, 9, 5)).toBe("Dec 20");
    expect(at(2025, 11, 22, 9, 5)).toBe("Dec 22, 2025");
  });
});
