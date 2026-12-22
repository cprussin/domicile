import { describe, expect, it } from "bun:test";

import { loginAddress } from "./login-address";

describe(loginAddress, () => {
  it("names an app by its id, with hyphens", () => {
    expect(loginAddress("org.gnome.Geary")).toBe(
      "https://org-gnome-geary.domicile-app/",
    );
  });

  it("keeps to what a host name allows", () => {
    expect(loginAddress("_My App_")).toBe("https://my-app.domicile-app/");
    expect(loginAddress("a".repeat(80))).toBe(
      `https://${"a".repeat(63)}.domicile-app/`,
    );
  });

  it("has none for an app with no id, or none a host can hold", () => {
    expect(loginAddress("")).toBeUndefined();
    expect(loginAddress("メール")).toBeUndefined();
  });
});
