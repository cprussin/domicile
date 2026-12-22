import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { deskBluetooth, deskBluetoothHardware } from "./react";

describe("the desk's Bluetooth watches", () => {
  it("are one per desktop", () => {
    const { domicile } = new FakeDesktop();

    expect(deskBluetooth(domicile)).toBe(deskBluetooth(domicile));
    expect(deskBluetoothHardware(domicile)).toBe(
      deskBluetoothHardware(domicile),
    );
  });
});
