import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";

import { domicileDesk } from "./desk";

const running = (code: number) => {
  const ran: (readonly string[])[] = [];
  const desk = domicileDesk({
    processes: {
      run: (argv) => {
        ran.push(argv);
        return Promise.resolve(
          Ok({ code, signal: undefined, stderr: "no app", stdout: "" }),
        );
      },
    },
  });
  return { desk, ran };
};

describe(domicileDesk, () => {
  it("opens a file in the user's app for it", async () => {
    const { desk, ran } = running(0);
    await desk.open("/f/a.txt");
    expect(ran).toEqual([["domicile", "open", "/f/a.txt"]]);
  });

  it("opens a file in an app the user names", async () => {
    const { desk, ran } = running(0);
    await desk.open("/f/a.txt", "editor.desktop");
    expect(ran).toEqual([
      ["domicile", "open", "--with", "editor.desktop", "/f/a.txt"],
    ]);
  });

  it("opens a terminal in a folder", async () => {
    const { desk, ran } = running(0);
    await desk.openTerminal("/f");
    expect(ran).toEqual([["domicile", "open", "--terminal", "/f"]]);
  });

  it("fails when nothing opens it", async () => {
    await expect(running(1).desk.open("/f/a.txt")).rejects.toThrow("no app");
    const missing: SystemError = {
      kind: SystemErrorKind.NotFound,
      message: "no domicile",
    };
    await expect(
      domicileDesk({
        processes: { run: () => Promise.resolve(Err(missing)) },
      }).open("/f"),
    ).rejects.toThrow("no domicile");
  });
});
