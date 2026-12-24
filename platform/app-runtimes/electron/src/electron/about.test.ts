import { describe, expect, it } from "bun:test";

import { aboutBox } from "./about.ts";

const app = { name: "Notes", version: "5.1.0" };

describe(aboutBox, () => {
  it("shows the app's own name and version when the app sets none", () => {
    expect(aboutBox(app, {})).toMatchObject({
      buttons: ["Close"],
      detail: "Version 5.1.0",
      message: "Notes",
    });
  });

  it("shows what the app sets, a line each", () => {
    expect(
      aboutBox(app, {
        applicationName: "Notes Pro",
        applicationVersion: "6 beta",
        authors: ["Ada", "Grace"],
        copyright: "© 2026 Notes",
        website: "https://notes.example",
      }),
    ).toMatchObject({
      detail: "Version 6 beta\n© 2026 Notes\nhttps://notes.example\nAda\nGrace",
      message: "Notes Pro",
    });
  });
});
