// What the app asks of the desktop: other apps, the clipboard and programs.

import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { Bus } from "@domicile-desktop/sdk/system";
import { z } from "zod";

export type Desk = {
  /** Opens a file or folder in the app for it. */
  open: (path: string) => Promise<void>;
  /** Starts a mail with these files on it, in the mail app. */
  email: (subject: string, paths: readonly string[]) => Promise<void>;
  copyText: (text: string) => Promise<void>;
  /** Copies a PNG. */
  copyPicture: (bytes: Uint8Array) => Promise<void>;
  /** Runs a shell command with the files' paths after it. */
  run: (command: string, paths: readonly string[]) => Promise<void>;
  /** Prints the window, through the desktop's print dialog. */
  print: () => void;
};

export const domicileDesk = (
  domicile: Pick<AppDomicile, "dbus" | "processes">,
  {
    clipboard,
    print,
  }: { clipboard: Pick<Clipboard, "write" | "writeText">; print: () => void },
): Desk => ({
  copyPicture: (bytes) =>
    clipboard.write([
      new ClipboardItem({
        "image/png": new Blob([bytes.slice()], { type: "image/png" }),
      }),
    ]),
  copyText: (text) => clipboard.writeText(text),
  email: async (subject, paths) => {
    const answered = await domicile.dbus.call({
      body: [
        "/org/freedesktop/portal/desktop/request/domicile_scanner/email",
        "domicile-scanner",
        "",
        {
          attachments: { signature: "as", value: [...paths] },
          subject: { signature: "s", value: subject },
        },
      ],
      bus: Bus.Session,
      destination: "org.freedesktop.impl.portal.desktop.domicile",
      interface: "org.freedesktop.impl.portal.Email",
      member: "ComposeEmail",
      path: "/org/freedesktop/portal/desktop",
      signature: "ossa{sv}",
    });
    answered.match({
      Err: (error) => {
        throw new Error("The mail app did not open", { cause: error });
      },
      Ok: ({ body }) => {
        if (emailAnswerSchema.parse(body)[0] !== 0) {
          throw new Error("No mail app opened");
        }
      },
    });
  },
  open: async (path) => {
    ended(
      "domicile open",
      await domicile.processes.run(["domicile", "open", path]),
    );
  },
  print,
  run: async (command, paths) => {
    ended(
      command,
      await domicile.processes.run([
        "sh",
        "-c",
        `${command} "$@"`,
        "sh",
        ...paths,
      ]),
    );
  },
});

/** Fails with what `command` printed, if it did not start or failed. */
const ended = (
  command: string,
  ran: Awaited<ReturnType<AppDomicile["processes"]["run"]>>,
) => {
  ran.match({
    Err: (error) => {
      throw new Error(`${command} did not start`, { cause: error });
    },
    Ok: ({ code, stderr }) => {
      if (code !== 0) {
        throw new Error(`${command} failed: ${stderr}`);
      }
    },
  });
};

/** `ua{sv}`: whether a mail app opened, and nothing. */
const emailAnswerSchema = z.tuple([z.number(), z.unknown()]);
