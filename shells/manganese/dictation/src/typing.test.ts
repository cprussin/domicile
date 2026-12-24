import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import type { KeyboardField } from "@domicile-desktop/sdk/screen-keyboard";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { startTyping } from "./typing";

type Desk = Parameters<typeof startTyping>[0];

const EDITOR: KeyboardField = {
  enabled: true,
  hints: [],
  purpose: "normal",
  surrounding: { anchor: 3, cursor: 3, text: "Hi." },
};

const REFUSED: SystemError = {
  kind: SystemErrorKind.NotFound,
  message: "another input method is the seat's",
};

/** A desk whose window has `field`; `undefined` when fcitx5 has the seat. */
const desk = (field: KeyboardField | undefined, exit = 0) => {
  const did: unknown[] = [];
  const domicile = {
    keyboard: {
      screen: () =>
        Promise.resolve(
          field === undefined
            ? Err(REFUSED)
            : Ok({
                ended: Promise.resolve(Ok("stopped" as const)),
                items: new ReadableStream<KeyboardField>({
                  start: (controller) => {
                    controller.enqueue(field);
                  },
                }),
                stop: () => did.push("left"),
              }),
        ),
      typeOnScreen: (typed) => {
        did.push(typed);
        return Promise.resolve(Ok("set" as const));
      },
    },
    processes: {
      run: (argv) => {
        did.push(argv);
        return Promise.resolve(
          Ok({ code: exit, signal: undefined, stderr: "no key", stdout: "" }),
        );
      },
    },
  } satisfies {
    keyboard: Pick<Desk["keyboard"], "screen" | "typeOnScreen">;
    processes: Pick<Desk["processes"], "run">;
  };
  return { did, domicile };
};

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

const released = () => Promise.resolve();

describe(startTyping, () => {
  it("commits into an editor that takes text, then leaves it", async () => {
    const { did, domicile } = desk(EDITOR);
    // A held modifier changes nothing of what an input method commits.
    const typing = startTyping(domicile, () => new Promise(() => undefined));
    await settled();
    await typing.ready();
    await typing.type("Bye.", false);
    typing.end();
    await settled();
    expect(did).toEqual([{ commit: " Bye." }, "left"]);
  });

  it("adds no space to a password", async () => {
    for (const purpose of ["password", "pin"] as const) {
      const { did, domicile } = desk({
        ...EDITOR,
        purpose,
        surrounding: undefined,
      });
      const typing = startTyping(domicile, released);
      await settled();
      await typing.type("Bye.", true);
      expect(did).toEqual([{ commit: "Bye." }]);
    }
  });

  it("presses keys where no editor takes text, once modifiers are up", async () => {
    for (const field of [{ ...EDITOR, enabled: false }, undefined]) {
      const { did, domicile } = desk(field);
      const { promise, resolve } = Promise.withResolvers<void>();
      const typing = startTyping(domicile, () => promise);
      await settled();
      const waited = { ready: false };
      const ready = typing.ready().then(() => {
        waited.ready = true;
      });
      await settled();
      expect(waited.ready).toBe(false);
      resolve();
      await ready;
      await typing.type("Bye.", true);
      expect(did).toEqual([["domicile", "type", " Bye."]]);
    }
  });

  it("rejects with why when no key types it", async () => {
    const { domicile } = desk(undefined, 1);
    const typing = startTyping(domicile, released);
    await expect(typing.type("é", false)).rejects.toThrow("no key");
  });
});
