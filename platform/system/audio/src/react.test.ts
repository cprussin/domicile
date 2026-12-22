import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { deskSound, deskSoundHardware } from "./react";

describe("the desk's sound watches", () => {
  it("are one per desktop", () => {
    const { domicile } = new FakeDesktop();

    expect(deskSound(domicile)).toBe(deskSound(domicile));
    expect(deskSoundHardware(domicile)).toBe(deskSoundHardware(domicile));
  });
});
