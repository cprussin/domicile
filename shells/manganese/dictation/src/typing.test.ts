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
  const hearing =
    Promise.withResolvers<ReadableStreamDefaultController<KeyboardField>>();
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
                    hearing.resolve(controller);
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
  /** The editor says `field` of itself. */
  const hear = (field: KeyboardField) => {
    hearing.promise
      .then((controller) => {
        controller.enqueue(field);
      })
      .catch((error: unknown) => {
        throw error;
      });
  };
  return { did, domicile, hear };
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

  describe("words that can still change", () => {
    const shown = (text: string) => {
      const end = new TextEncoder().encode(text).length;
      return { preedit: { cursorBegin: end, cursorEnd: end, text } };
    };

    it("show in the editor, and what was said takes their place", async () => {
      const { did, domicile, hear } = desk(EDITOR);
      const typing = startTyping(domicile, released);
      await settled();
      expect(await typing.show("Wé", false)).toBe(true);
      // Some editors count them in their text, which moves no space.
      hear({
        ...EDITOR,
        surrounding: { anchor: 3, cursor: 3, text: "Hi. Wé" },
      });
      hear({ ...EDITOR, surrounding: { anchor: 0, cursor: 0, text: "" } });
      await settled();
      await typing.show("We should", false);
      await typing.type("We should go.", false);
      typing.end();
      await settled();
      expect(did).toEqual([
        shown(" Wé"),
        shown(" We should"),
        { commit: " We should go." },
        "left",
      ]);
    });

    it("wait for the editor to have taken the last ones", async () => {
      const { did, domicile, hear } = desk(EDITOR);
      const patience = Promise.withResolvers<void>();
      const typing = startTyping(domicile, released, () => patience.promise);
      await settled();
      const showing = [typing.show("We", false), typing.show("We go", false)];
      const typed = typing.type("We go.", false);
      await settled();
      expect(did).toEqual([shown(" We")]);
      hear(EDITOR);
      await settled();
      expect(did).toEqual([shown(" We"), shown(" We go")]);
      // An editor need not say anything.
      patience.resolve();
      await Promise.all([...showing, typed]);
      expect(did.slice(2)).toEqual([{ commit: " We go." }]);
    });

    it("are taken back when nothing is typed", async () => {
      const { did, domicile } = desk(EDITOR);
      const typing = startTyping(domicile, released, released);
      await settled();
      await typing.show("We", false);
      typing.end();
      await settled();
      expect(did).toEqual([shown(" We"), {}, "left"]);
    });

    it("are the editor's once it lets them go, as at a click elsewhere", async () => {
      const { did, domicile, hear } = desk(EDITOR);
      const typing = startTyping(domicile, released);
      await settled();
      hear({ ...EDITOR, enabled: false });
      hear(EDITOR);
      await settled();
      expect(typing.moved()).toBe(false);
      await typing.show("We", false);
      expect(typing.moved()).toBe(false);
      hear({ ...EDITOR, enabled: false });
      hear(EDITOR);
      await settled();
      expect(typing.moved()).toBe(true);
      expect(await typing.show("We should", false)).toBe(false);
      typing.end();
      await settled();
      expect(did).toEqual([shown(" We"), "left"]);
    });

    it("show nowhere that takes only key presses", async () => {
      for (const field of [{ ...EDITOR, enabled: false }, undefined]) {
        const { did, domicile } = desk(field);
        const typing = startTyping(domicile, released);
        await settled();
        expect(await typing.show("We", false)).toBe(false);
        expect(did).toEqual([]);
      }
    });

    it("show nowhere while they are a secret", async () => {
      const { did, domicile } = desk({ ...EDITOR, purpose: "password" });
      const typing = startTyping(domicile, released);
      await settled();
      expect(await typing.show("We", false)).toBe(true);
      expect(did).toEqual([]);
    });

    it("show their end when they are too long for one message", async () => {
      const { did, domicile } = desk(EDITOR);
      const typing = startTyping(domicile, released);
      await settled();
      await typing.show(`${"é".repeat(1999)} ${"é".repeat(1500)} end`, false);
      expect(did).toEqual([shown(`…${"é".repeat(1500)} end`)]);
    });
  });
});
