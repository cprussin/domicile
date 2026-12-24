import { describe, expect, it } from "bun:test";

import { importedTitle, sourceDetail } from "./import-source";

const SOURCE = {
  account: undefined,
  from: "Google Chrome",
  id: "google-chrome/Default",
  lastImport: undefined,
  profile: "Personal",
};

describe(sourceDetail, () => {
  it("names the browser alone", () => {
    expect(sourceDetail(SOURCE)).toBe("Google Chrome");
  });

  it("adds the account and the last import", () => {
    expect(
      sourceDetail(
        {
          ...SOURCE,
          account: "sam@example.com",
          lastImport: new Date(2026, 9, 9, 12).getTime(),
        },
        "en-US",
      ),
    ).toBe("Google Chrome · sam@example.com · Last imported Oct 9");
  });
});

describe(importedTitle, () => {
  it("counts the visits", () => {
    expect(
      [0, 1, 12_431].map((added) => importedTitle(added, "en-US")),
    ).toEqual([
      "Your history is up to date",
      "Imported 1 visit",
      "Imported 12,431 visits",
    ]);
  });
});
