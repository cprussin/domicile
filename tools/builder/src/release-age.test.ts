import { describe, expect, it } from "bun:test";

import { ageSettings } from "./release-age";

describe("ageSettings", () => {
  it("has bun skip versions younger than the wait", () => {
    expect(Bun.TOML.parse(ageSettings("oak", 7) ?? "")).toEqual({
      install: { minimumReleaseAge: 604_800, minimumReleaseAgeExcludes: [] },
    });
  });

  it("lets a package through that is asked for at a version", () => {
    for (const [spec, name] of [
      ["oak@2.5.0", "oak"],
      ["@me/oak@2.5.0-beta.1", "@me/oak"],
    ] as const) {
      expect(Bun.TOML.parse(ageSettings(spec, 7) ?? "")).toMatchObject({
        install: { minimumReleaseAgeExcludes: [name] },
      });
    }
    expect(Bun.TOML.parse(ageSettings("oak@^2", 7) ?? "")).toMatchObject({
      install: { minimumReleaseAgeExcludes: [] },
    });
  });

  it("leaves bun alone without a wait", () => {
    expect(ageSettings("oak", undefined)).toBeUndefined();
  });
});
