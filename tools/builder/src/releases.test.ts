import { describe, expect, it } from "bun:test";

import {
  ageOf,
  isHeldBack,
  parseReleases,
  publishedOn,
  waiting,
} from "./releases";

const now = new Date(2026, 11, 22, 17, 0);
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

const releases = parseReleases(
  JSON.stringify({
    "dist-tags": { latest: "2.5.0" },
    time: { "2.4.0": daysAgo(10), "2.5.0": daysAgo(1) },
  }),
);

describe("parseReleases", () => {
  it("reads a registry that gives no times", () => {
    expect(parseReleases('{"dist-tags":{"latest":"1.0.0"}}')).toEqual({
      latest: "1.0.0",
      times: {},
    });
  });
});

describe("publishedOn", () => {
  it("is the day and how long ago that was", () => {
    expect(publishedOn(releases, "2.4.0", now)).toBe(
      "December 12, 10 days ago",
    );
    expect(publishedOn(releases, "2.5.0", now)).toBe("December 21, a day ago");
    expect(publishedOn(releases, "9.9.9", now)).toBeUndefined();
  });

  it("has the year if it isn't this one", () => {
    const old = parseReleases(
      JSON.stringify({
        "dist-tags": {},
        time: { "1.0.0": new Date(2025, 0, 3, 12).toISOString() },
      }),
    );
    expect(publishedOn(old, "1.0.0", now)).toStartWith("January 3, 2025, ");
  });
});

describe("ageOf", () => {
  it("is in days", () => {
    expect(ageOf(releases, "2.5.0", now)).toBe("a day old");
    expect(ageOf(releases, "2.4.0", now)).toBe("10 days old");
  });

  it("is less than a day at first", () => {
    const fresh = parseReleases(
      JSON.stringify({ "dist-tags": {}, time: { "1.0.0": daysAgo(0.5) } }),
    );
    expect(ageOf(fresh, "1.0.0", now)).toBe("less than a day old");
  });
});

describe("isHeldBack", () => {
  it("is a version younger than the wait", () => {
    expect(isHeldBack(releases, "2.5.0", 7, now)).toBe(true);
    expect(isHeldBack(releases, "2.4.0", 7, now)).toBe(false);
    expect(isHeldBack(releases, "2.5.0", undefined, now)).toBe(false);
  });
});

describe("waiting", () => {
  it("is the latest version, while it's held back", () => {
    expect(waiting(releases, 7, now)).toEqual({
      age: "a day old",
      version: "2.5.0",
    });
    expect(waiting(releases, 1, now)).toBeUndefined();
    expect(waiting(releases, undefined, now)).toBeUndefined();
  });
});
