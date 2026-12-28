import { describe, expect, it } from "bun:test";

import type {
  MessageBoxRequest,
  ShowMessageBoxMessage,
} from "./message-boxes.ts";
import { boxFor, createMessageBoxes } from "./message-boxes.ts";

describe("boxFor", () => {
  it("passes the app's box on as the engine takes it", () => {
    expect(
      boxFor(3, 7, {
        buttons: ["Cancel", "Quit"],
        cancelId: 0,
        checkboxChecked: true,
        checkboxLabel: "Don't ask again",
        defaultId: 1,
        detail: "Any conversation still generating will stop.",
        message: "Quit Claude?",
        title: "Claude",
        type: "question",
      }),
    ).toEqual({
      box: 7,
      box_type: "question",
      buttons: ["Cancel", "Quit"],
      cancel_id: 0,
      checkbox_checked: true,
      checkbox_label: "Don't ask again",
      default_id: 1,
      detail: "Any conversation still generating will stop.",
      message: "Quit Claude?",
      title: "Claude",
      type: "show_message_box",
      window: 3,
    });
  });

  it("gives a box with no buttons one OK, which Enter presses", () => {
    const box = boxFor(1, 1, { message: "Saved" });

    expect([box.buttons, box.default_id, box.cancel_id]).toEqual([
      ["OK"],
      0,
      0,
    ]);
    expect(box.box_type).toBe("none");
  });

  it("shows no `&` marking a button's access key when the app says it has them", () => {
    const buttons = ["&Save", "Save && Quit", "snake_case", "Cancel"];

    expect(
      boxFor(1, 1, { buttons, message: "", normalizeAccessKeys: true }).buttons,
    ).toEqual(["Save", "Save & Quit", "snake_case", "Cancel"]);
  });

  it("shows no `_` marking a button's access key otherwise, as GTK does", () => {
    expect(
      boxFor(1, 1, {
        buttons: ["_Save All", "Do_n't Save", "snake__case", "R&D", "Cancel"],
        message: "",
      }).buttons,
    ).toEqual(["Save All", "Don't Save", "snake_case", "R&D", "Cancel"]);
  });

  it("finds the cancel button as Electron does when the app names none", () => {
    expect(
      boxFor(1, 1, { buttons: ["Save", "Don't Save", "&Cancel"], message: "" })
        .cancel_id,
    ).toBe(2);
    expect(
      boxFor(1, 1, { buttons: ["Yes", "No"], message: "" }).cancel_id,
    ).toBe(1);
    expect(
      boxFor(1, 1, { buttons: ["Retry", "Give Up"], message: "" }).cancel_id,
    ).toBe(0);
  });

  it("ignores a default or cancel past the buttons, as Electron does", () => {
    const box = boxFor(1, 1, {
      buttons: ["OK", "Cancel"],
      cancelId: 5,
      defaultId: 2,
      message: "",
    });

    expect([box.default_id, box.cancel_id]).toEqual([-1, 1]);
  });

  it("throws for more buttons than the engine takes", () => {
    expect(() =>
      boxFor(1, 1, {
        buttons: Array.from({ length: 17 }, (_, index) => index.toString()),
        message: "",
      }),
    ).toThrow("at most 16 buttons");
  });
});

describe("createMessageBoxes", () => {
  it("resolves each box with its own answer", async () => {
    const sent: ShowMessageBoxMessage[] = [];
    const boxes = createMessageBoxes((message) => {
      sent.push(message as ShowMessageBoxMessage);
    });

    const first = boxes.ask(3, { message: "First?" });
    const second = boxes.ask(3, { message: "Second?" });
    boxes.hear({
      box: sent[1]?.box ?? 0,
      checkbox_checked: false,
      response: 0,
      type: "message_box_answered",
      window: 3,
    });
    boxes.hear({
      box: sent[0]?.box ?? 0,
      checkbox_checked: true,
      response: 1,
      type: "message_box_answered",
      window: 3,
    });

    expect(await first).toEqual({ checkboxChecked: true, response: 1 });
    expect(await second).toEqual({ checkboxChecked: false, response: 0 });
    expect(sent.map(({ message }) => message)).toEqual(["First?", "Second?"]);
  });

  it("rejects a box the engine can't take, sending nothing", async () => {
    const sent: ShowMessageBoxMessage[] = [];
    const boxes = createMessageBoxes((message) => {
      sent.push(message as ShowMessageBoxMessage);
    });

    await expect(
      boxes.ask(3, { buttons: Array(17).fill("x"), message: "" }),
    ).rejects.toThrow("at most 16 buttons");
    expect(sent).toEqual([]);
  });

  it("shows a box of an app with no window in a window of its own, until answered", async () => {
    const sent: MessageBoxRequest[] = [];
    const boxes = createMessageBoxes((message) => sent.push(message));

    const answer = boxes.askAlone(9, "Element", { message: "No keyring" });

    expect(sent).toEqual([
      { title: "Element", type: "open_window", url: "about:blank", window: 9 },
      boxFor(9, 1, { message: "No keyring" }),
    ]);
    boxes.hear({
      box: 1,
      checkbox_checked: false,
      response: 0,
      type: "message_box_answered",
      window: 9,
    });
    expect(await answer).toEqual({ checkboxChecked: false, response: 0 });
    expect(sent.slice(2)).toEqual([{ type: "destroy_window", window: 9 }]);
  });

  it("cancels a box in its own window as the user closes the window", () => {
    const sent: MessageBoxRequest[] = [];
    const boxes = createMessageBoxes((message) => sent.push(message));
    void boxes.askAlone(9, "Element", { message: "No keyring" });

    boxes.closeAsked(9);
    // An app's own window goes through its `close` listeners instead.
    boxes.closeAsked(3);

    // The engine answers the box with its cancel as the window goes.
    expect(sent.slice(2)).toEqual([{ type: "destroy_window", window: 9 }]);
  });

  it("closes its own window when the box can't be asked", async () => {
    const sent: MessageBoxRequest[] = [];
    const boxes = createMessageBoxes((message) => sent.push(message));

    await expect(
      boxes.askAlone(9, "Element", {
        buttons: Array.from({ length: 17 }, String),
        message: "Too many",
      }),
    ).rejects.toThrow();
    expect(sent.at(-1)).toEqual({ type: "destroy_window", window: 9 });
  });

  it("closes a box whose signal aborts, and resolves as the engine answers it", async () => {
    const sent: MessageBoxRequest[] = [];
    const boxes = createMessageBoxes((message) => sent.push(message));
    const abort = new AbortController();
    const answer = boxes.ask(3, { message: "Quit?", signal: abort.signal });

    abort.abort();

    expect(sent.slice(1)).toEqual([
      { box: 1, type: "close_message_box", window: 3 },
    ]);
    boxes.hear({
      box: 1,
      checkbox_checked: false,
      response: 0,
      type: "message_box_answered",
      window: 3,
    });
    expect(await answer).toEqual({ checkboxChecked: false, response: 0 });
  });

  it("asks nothing of the engine for a signal that aborts after the answer", () => {
    const sent: MessageBoxRequest[] = [];
    const boxes = createMessageBoxes((message) => sent.push(message));
    const abort = new AbortController();
    void boxes.ask(3, { message: "Quit?", signal: abort.signal });
    boxes.hear({
      box: 1,
      checkbox_checked: false,
      response: 0,
      type: "message_box_answered",
      window: 3,
    });

    abort.abort();

    expect(sent).toHaveLength(1);
  });

  it("never shows a box whose signal aborted already, canceling it", async () => {
    const sent: MessageBoxRequest[] = [];
    const boxes = createMessageBoxes((message) => sent.push(message));
    const options = {
      buttons: ["Quit", "Cancel"],
      checkboxChecked: true,
      message: "Quit?",
      signal: AbortSignal.abort(),
    };

    expect(await boxes.ask(3, options)).toEqual({
      checkboxChecked: true,
      response: 1,
    });
    expect(await boxes.askAlone(9, "Element", options)).toEqual({
      checkboxChecked: true,
      response: 1,
    });
    expect(sent).toEqual([]);
  });

  it("throws for an answer to a box nothing asked", () => {
    const boxes = createMessageBoxes(() => undefined);

    expect(() => {
      boxes.hear({
        box: 9,
        checkbox_checked: false,
        response: 0,
        type: "message_box_answered",
        window: 3,
      });
    }).toThrow("which nothing asked");
  });
});

describe("boxWindow", () => {
  const window = (id: number, open: boolean, showing = true) => ({
    id,
    isOpen: () => open,
    isShowing: () => showing,
  });

  it("goes over the window named, else the latest with a page, else none", async () => {
    const { boxWindow } = await import("./message-boxes.ts");
    const windows = (...all: ReturnType<typeof window>[]) => ({
      getAllWindows: () => all,
    });

    expect(
      boxWindow({ id: 1 }, windows(window(1, true), window(2, true))),
    ).toBe(1);
    expect(
      boxWindow({ id: 3 }, windows(window(2, true), window(3, false))),
    ).toBe(2);
    expect(
      boxWindow(undefined, windows(window(2, true), window(3, true, false))),
    ).toBe(2);
    expect(boxWindow({ id: 1 }, windows(window(1, false)))).toBeUndefined();
    expect(() => boxWindow({}, windows())).toThrow(
      expect.objectContaining({ name: "TypeError" }),
    );
  });

  it("goes over no window the app hid, even the one named", async () => {
    const { boxWindow } = await import("./message-boxes.ts");
    const hidden = { getAllWindows: () => [window(1, true, false)] };

    expect(boxWindow(undefined, hidden)).toBeUndefined();
    expect(boxWindow({ id: 1 }, hidden)).toBeUndefined();
  });
});
