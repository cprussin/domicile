import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { deskNetwork } from "./react";

describe("the desk's network watches", () => {
  it("are one per desktop", () => {
    const { domicile } = new FakeDesktop();

    expect(deskNetwork(domicile)).toBe(deskNetwork(domicile));
  });
});
