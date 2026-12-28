import { describe, expect, it } from "bun:test";

import { Err } from "@cprussin/option-result";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { describeApps } from "./describe-apps";
import { fakeDesktop } from "./fake-desktop";

describe("describeApps", () => {
  it("names each id as the desk does, with its icon", async () => {
    const system = fakeDesktop({}, undefined, undefined, {
      icons: { evince: "data:image/svg+xml;base64,c3Zn" },
      names: {
        "org.example.Unknown": { icon: "org.example.Unknown", name: "Unknown" },
        "org.gnome.Evince": { icon: "evince", name: "Document Viewer" },
      },
    });

    const described = await describeApps(system, [
      "org.gnome.Evince",
      "org.example.Unknown",
    ]);

    expect(described.unwrapOr([])).toStrictEqual([
      {
        icon: "data:image/svg+xml;base64,c3Zn",
        id: "org.gnome.Evince",
        name: "Document Viewer",
      },
      { icon: undefined, id: "org.example.Unknown", name: "Unknown" },
    ]);
  });

  it("draws icons from the config's icon theme, at a row's size, in one call", async () => {
    const system = fakeDesktop({}, undefined, "Papirus", {
      names: {
        "org.gnome.Evince": { icon: "evince", name: "Document Viewer" },
        "org.gnome.Nautilus": { icon: "files", name: "Files" },
      },
    });

    await describeApps(system, ["org.gnome.Evince", "org.gnome.Nautilus"]);

    expect(system.iconQueries).toStrictEqual([
      {
        names: ["evince", "files"],
        query: { contexts: ["apps"], size: 48, theme: "Papirus" },
      },
    ]);
  });

  it("names them with hicolor's icons in a shell that may not read the icon theme", async () => {
    const system = fakeDesktop({}, undefined, "Papirus", {
      icons: { evince: "data:image/svg+xml;base64,c3Zn" },
      names: {
        "org.gnome.Evince": { icon: "evince", name: "Document Viewer" },
      },
    });

    const described = await describeApps(
      {
        ...system,
        dbus: {
          ...system.dbus,
          call: () =>
            Promise.resolve(
              Err({
                kind: SystemErrorKind.PermissionDenied,
                message: 'a-shell needs "icon-theme"',
              }),
            ),
        },
      },
      ["org.gnome.Evince"],
    );

    expect(described.unwrapOr([])).toStrictEqual([
      {
        icon: "data:image/svg+xml;base64,c3Zn",
        id: "org.gnome.Evince",
        name: "Document Viewer",
      },
    ]);
    expect(system.iconQueries[0]?.query.theme).toBeUndefined();
  });
});
