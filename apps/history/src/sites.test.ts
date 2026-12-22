import { describe, expect, it } from "bun:test";

import type { Entry } from "./history-page";
import { topSites } from "./sites";

const entry = (url: string, favicon?: string): Entry => ({
  day: 0,
  favicon,
  id: url,
  time: 0,
  title: "",
  url,
  visits: [0],
});

describe(topSites, () => {
  it("counts each site's rows, most first, with an icon one has", () => {
    expect(
      topSites(
        [
          entry("https://dogs.test/"),
          entry("https://www.cats.test/a"),
          entry("https://cats.test/b", "data:b"),
        ],
        5,
      ),
    ).toEqual([
      { count: 2, favicon: "data:b", site: "cats.test" },
      { count: 1, favicon: undefined, site: "dogs.test" },
    ]);
  });

  it("keeps no more than the limit", () => {
    expect(
      topSites([entry("https://a.test/"), entry("https://b.test/")], 1),
    ).toHaveLength(1);
  });
});
