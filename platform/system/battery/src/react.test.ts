import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { deskBattery, deskBatteryHardware } from "./react";

describe("the desk's battery watches", () => {
  it("are one per desktop", () => {
    const { domicile } = new FakeDesktop();

    expect(deskBattery(domicile)).toBe(deskBattery(domicile));
    expect(deskBatteryHardware(domicile)).toBe(deskBatteryHardware(domicile));
  });
});
