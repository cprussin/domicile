import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import type { Openers, SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { fakeDesktop, installedApp } from "./fake-desktop";
import { nothingOpens, opens, pickAnyApp } from "./opens";

const viewer = installedApp("viewer.desktop", "Viewer");
const DESKTOP = fakeDesktop({}, undefined, undefined, {
  openers: {
    "a.kra": {
      contentType: "application/x-krita",
      known: false,
      openers: [{ app: viewer, command: ["viewer", "a.kra"] }],
    },
    "a.pdf": {
      contentType: "application/pdf",
      known: true,
      openers: [{ app: viewer, command: ["viewer", "a.pdf"] }],
    },
  },
});

describe(opens, () => {
  it("is true when an app opens the file", async () => {
    expect(await opens(DESKTOP, "a.pdf")).toStrictEqual(Ok(true));
  });

  it("is false when none does, though it offers every app", async () => {
    expect(await opens(DESKTOP, "a.kra")).toStrictEqual(Ok(false));
  });

  it("is false of a file that is gone", async () => {
    expect(await opens(DESKTOP, "gone.pdf")).toStrictEqual(Ok(false));
  });

  it("says why it can't tell", async () => {
    const refused = {
      kind: SystemErrorKind.PermissionDenied,
      message: "a.pdf",
    };
    const apps = {
      ...DESKTOP.apps,
      openers: () => Promise.resolve(Err<Openers, SystemError>(refused)),
    };

    expect(await opens({ apps }, "a.pdf")).toStrictEqual(Err(refused));
  });
});

describe(nothingOpens, () => {
  it("names the kind of file by its extension", () => {
    expect(nothingOpens("Art/Drawing.KRA")).toBe(
      "No app on this computer can open .kra files.",
    );
  });

  it("says this file for one with no extension", () => {
    expect(nothingOpens("NOTES")).toBe(
      "No app on this computer can open this file.",
    );
    expect(nothingOpens(".bashrc")).toBe(
      "No app on this computer can open this file.",
    );
  });
});

describe(pickAnyApp, () => {
  it("names the kind of file no app is set up for", () => {
    expect(pickAnyApp("Art/Drawing.KRA")).toBe(
      "No app is set up for .kra files. Pick any app to try.",
    );
    expect(pickAnyApp("Makefile")).toBe(
      "No app is set up for this file. Pick any app to try.",
    );
  });
});
