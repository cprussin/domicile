import { describe, expect, it } from "bun:test";
import { None, Ok, Some } from "@cprussin/option-result";

import { fakeDesktop } from "./fake-desktop";
import { opener } from "./opener";

const DESKTOP = fakeDesktop({}, undefined, undefined, {
  linkOpeners: { "zoommtg:x": "us.zoom.Zoom.desktop" },
});

describe("opener", () => {
  it("names it by its desktop file ID without `.desktop`", async () => {
    expect(await opener(DESKTOP, "zoommtg:x")).toStrictEqual(
      Ok(Some("us.zoom.Zoom")),
    );
  });

  it("finds none when nothing opens it, or it would browse", async () => {
    expect(await opener(DESKTOP, "https://example.com")).toStrictEqual(
      Ok(None()),
    );
  });
});
