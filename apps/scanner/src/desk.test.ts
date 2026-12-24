import { describe, expect, it, mock } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import type { DbusBody, DbusCall } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { domicileDesk } from "./desk";

const deskOver = (body: DbusBody["body"] = [0, {}]) => {
  const call = mock((_call: DbusCall) =>
    Promise.resolve(Ok({ body, signature: "ua{sv}" })),
  );
  const run = mock((_argv: readonly string[]) =>
    Promise.resolve(Ok({ code: 0, stderr: "", stdout: "" })),
  );
  const clipboard = {
    write: mock(async (_items: ClipboardItem[]) => undefined),
    writeText: mock(async (_text: string) => undefined),
  };
  const desk = domicileDesk({ dbus: { call }, processes: { run } } as never, {
    clipboard,
    print: mock(),
  });
  return { call, clipboard, desk, run };
};

describe(domicileDesk, () => {
  it("starts a mail with the files on it", async () => {
    const { call, desk } = deskOver();
    await desk.email("Lease", ["/a/Lease.pdf"]);
    const [asked] = call.mock.calls[0] ?? [];
    expect(asked).toMatchObject({
      member: "ComposeEmail",
      signature: "ossa{sv}",
    });
    expect(asked?.body?.[3]).toEqual({
      attachments: { signature: "as", value: ["/a/Lease.pdf"] },
      subject: { signature: "s", value: "Lease" },
    });
  });

  it("fails when no mail app opens", async () => {
    await expect(deskOver([2, {}]).desk.email("Lease", [])).rejects.toThrow(
      "No mail app opened",
    );
    const { call, desk } = deskOver();
    call.mockResolvedValueOnce(
      Err({ kind: SystemErrorKind.Dbus, message: "gone" }) as never,
    );
    await expect(desk.email("Lease", [])).rejects.toThrow("did not open");
  });

  it("opens files with Domicile, and runs commands over them", async () => {
    const { desk, run } = deskOver();
    await desk.open("/a/b.pdf");
    expect(run).toHaveBeenCalledWith(["domicile", "open", "/a/b.pdf"]);
    await desk.run("gzip -k", ["/a/b.pdf", "/a/c.pdf"]);
    expect(run).toHaveBeenCalledWith([
      "sh",
      "-c",
      'gzip -k "$@"',
      "sh",
      "/a/b.pdf",
      "/a/c.pdf",
    ]);
  });

  it("says why a command failed", async () => {
    const { desk, run } = deskOver();
    run.mockResolvedValueOnce(Ok({ code: 1, stderr: "no drive", stdout: "" }));
    await expect(desk.run("upload", [])).rejects.toThrow(
      "upload failed: no drive",
    );
    run.mockResolvedValueOnce(
      Err({ kind: SystemErrorKind.NotFound, message: "gone" }) as never,
    );
    await expect(desk.open("/a/b.pdf")).rejects.toThrow(
      "domicile open did not start",
    );
  });

  it("copies text and pictures", async () => {
    const { clipboard, desk } = deskOver();
    await desk.copyText("Gas bill");
    expect(clipboard.writeText).toHaveBeenCalledWith("Gas bill");
    await desk.copyPicture(new Uint8Array([1, 2]));
    const [items] = clipboard.write.mock.calls[0] ?? [];
    expect(items?.[0]?.types).toEqual(["image/png"]);
  });
});
