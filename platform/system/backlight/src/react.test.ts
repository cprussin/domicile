import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { deskBacklight, deskBacklightHardware } from "./react";

describe("the desk's backlight watches", () => {
  it("are one per desktop", () => {
    const { domicile } = new FakeDesktop();

    expect(deskBacklight(domicile)).toBe(deskBacklight(domicile));
    expect(deskBacklightHardware(domicile)).toBe(
      deskBacklightHardware(domicile),
    );
  });
});
