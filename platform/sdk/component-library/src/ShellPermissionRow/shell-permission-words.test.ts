import { describe, expect, it } from "bun:test";

import {
  shellPermissionName,
  shellPermissionNamed,
  shellPermissionWords,
} from "./shell-permission-words";

describe("shellPermissionNamed", () => {
  it("reads what shellPermissionName writes", () => {
    for (const permission of [
      { permission: "screen" },
      { permission: "signed-in-pages", site: "https://a.example:8443" },
    ] as const) {
      expect(shellPermissionNamed(shellPermissionName(permission))).toEqual(
        permission,
      );
    }
  });

  it("knows no permission without words, or a site that is none", () => {
    for (const name of [
      "fly",
      "screen https://mail.google.com",
      "signed-in-pages http://mail.google.com",
      "signed-in-pages https://mail.google.com/inbox",
      "signed-in-pages https://mail.google.com https://bank.example",
      "signed-in-pages ",
      "",
    ]) {
      expect(shellPermissionNamed(name)).toBeUndefined();
    }
  });
});

describe("shellPermissionWords", () => {
  it("names the website, with a port that isn't the usual one", () => {
    expect(
      shellPermissionWords({
        permission: "signed-in-pages",
        site: "https://a.example:8443",
      }).does,
    ).toBe("Use a.example:8443 as you");
  });

  it("has none for one website where the permission is for all", () => {
    expect(() =>
      shellPermissionWords({
        permission: "screen",
        site: "https://a.example",
      }),
    ).toThrow("screen is not for one website");
  });
});
