import { describe, expect, it } from "bun:test";

import { arrivals } from "./arrivals";
import { notification } from "./notification.fixture";

describe("arrivals", () => {
  it("is what came since the last page, the first time the desk says", () => {
    // A page that has just connected, or reloaded, is told every notification
    // nobody has cleared.
    const seen = notification({ id: 1, time: 1 });
    const missed = notification({ id: 2, time: 2 });

    expect(arrivals({ toasted: 1 }, [seen, missed])).toEqual([missed]);
  });

  it("is each one the page had not been told", () => {
    const one = notification({ id: 1 });
    const two = notification({ id: 2 });

    expect(arrivals([one], [one, two])).toEqual([two]);
  });

  it("is one its sender replaced, which is news again", () => {
    const downloading = notification({
      id: 1,
      summary: "Downloading",
      time: 1,
    });
    const downloaded = notification({ id: 1, summary: "Downloaded", time: 2 });

    expect(arrivals([downloading], [downloaded])).toEqual([downloaded]);
  });

  it("is nothing for one that went", () => {
    expect(arrivals([notification({ id: 1 })], [])).toEqual([]);
  });
});
