import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { deskPlayers } from "./react";

describe("the desk's player watch", () => {
  it("is one per desktop", () => {
    const { domicile } = new FakeDesktop();

    expect(deskPlayers(domicile)).toBe(deskPlayers(domicile));
  });
});
