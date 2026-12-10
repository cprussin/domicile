import { describe, expect, it } from "bun:test";

import type { NewTabOptions } from "./new-tab-page";
import { newTabPage } from "./new-tab-page";

const OPTIONS: NewTabOptions = {
  address: "file:///home/me/start.html",
  opens: "launcher",
};

describe("newTabPage", () => {
  it("opens the launcher by default", () => {
    expect(newTabPage(OPTIONS)).toBeUndefined();
  });

  it("opens a blank page", () => {
    expect(newTabPage({ ...OPTIONS, opens: "blank page" })).toBe(
      "about:blank",
    );
  });

  it("opens the address", () => {
    expect(newTabPage({ ...OPTIONS, opens: "address" })).toBe(
      "file:///home/me/start.html",
    );
  });

  it("keeps the launcher until an address is given", () => {
    expect(newTabPage({ address: "", opens: "address" })).toBeUndefined();
  });
});
