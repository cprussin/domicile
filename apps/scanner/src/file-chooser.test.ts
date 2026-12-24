import { describe, expect, it, mock } from "bun:test";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type {
  DbusBody,
  DbusCall,
  SystemError,
} from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { portalFileChooser } from "./file-chooser";

const answering = (answer: Result<DbusBody, SystemError>) => {
  const call = mock((_call: DbusCall) => Promise.resolve(answer));
  return { call, chooser: portalFileChooser({ call }) };
};

const chose = (...uris: string[]): Result<DbusBody, SystemError> =>
  Ok({
    body: [0, { uris: { signature: "as", value: uris } }],
    signature: "ua{sv}",
  });

describe("portalFileChooser", () => {
  it("asks where to save one file", async () => {
    const { call, chooser } = answering(chose("file:///home/me/My%20scan.pdf"));
    expect(
      await chooser.saveOne({ folder: "/home/me", name: "Scan.pdf" }),
    ).toBe("/home/me/My scan.pdf");
    const [asked] = call.mock.calls[0] ?? [];
    expect(asked).toMatchObject({
      interface: "org.freedesktop.impl.portal.FileChooser",
      member: "SaveFile",
      signature: "osssa{sv}",
    });
    expect(asked?.body?.[4]).toEqual({
      current_folder: {
        signature: "ay",
        value: [...new TextEncoder().encode("/home/me"), 0],
      },
      current_name: { signature: "s", value: "Scan.pdf" },
    });
  });

  it("asks for pictures and PDFs to add", async () => {
    const { call, chooser } = answering(chose("file:///home/me/a.pdf"));
    expect(await chooser.open()).toEqual(["/home/me/a.pdf"]);
    const [asked] = call.mock.calls[0] ?? [];
    expect(asked?.member).toBe("OpenFile");
    expect(asked?.body?.[4]).toMatchObject({
      filters: { signature: "a(sa(us))" },
      multiple: { signature: "b", value: true },
    });
  });

  it("asks for a color profile by its ending", async () => {
    const { call, chooser } = answering(chose("file:///home/me/scanner.icc"));
    expect(await chooser.openProfile()).toBe("/home/me/scanner.icc");
    expect(call.mock.calls[0]?.[0].body?.[4]).toEqual({
      filters: {
        signature: "a(sa(us))",
        value: [
          [
            "Color profiles",
            [
              [0, "*.icc"],
              [0, "*.icm"],
            ],
          ],
        ],
      },
    });
  });

  it("asks for a color card's data, whatever its ending", async () => {
    const { chooser } = answering(chose("file:///home/me/R190808.txt"));
    expect(await chooser.openCardData()).toBe("/home/me/R190808.txt");
  });

  it("asks for one folder for several files", async () => {
    const { call, chooser } = answering(
      chose("file:///tmp/1.jpg", "file:///tmp/2.jpg"),
    );
    expect(await chooser.saveAll({ names: ["1.jpg", "2.jpg"] })).toEqual([
      "/tmp/1.jpg",
      "/tmp/2.jpg",
    ]);
    expect(call.mock.calls[0]?.[0]).toMatchObject({ member: "SaveFiles" });
  });

  it("keeps the names asked for, whatever is there already", async () => {
    const { chooser } = answering(
      chose("file:///tmp/My%20scans/1(1).jpg", "file:///tmp/My%20scans/2.jpg"),
    );
    expect(await chooser.saveAll({ names: ["1.jpg", "2.jpg"] })).toEqual([
      "/tmp/My scans/1.jpg",
      "/tmp/My scans/2.jpg",
    ]);
  });

  it("gives nothing once canceled", async () => {
    const { chooser } = answering(Ok({ body: [1, {}], signature: "ua{sv}" }));
    expect(await chooser.saveOne({ name: "Scan.pdf" })).toBeUndefined();
  });

  it("fails when the desktop refuses or can't be asked", async () => {
    const refused = answering(Ok({ body: [2, {}], signature: "ua{sv}" }));
    await expect(refused.chooser.saveOne({ name: "Scan.pdf" })).rejects.toThrow(
      "refused",
    );
    const broken = answering(
      Err({ kind: SystemErrorKind.Dbus, message: "gone" } as never),
    );
    await expect(broken.chooser.saveOne({ name: "Scan.pdf" })).rejects.toThrow(
      "did not open",
    );
  });
});
