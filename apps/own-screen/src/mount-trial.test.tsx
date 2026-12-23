import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Ask } from "./mount-page";
import { mountTrial } from "./mount-trial";

const HARBOR = { backTo: "Manganese", changes: null, trying: "Harbor" };

const changed = (changes: object) => ({
  ...HARBOR,
  changes: { changing: false, made: 0, note: null, ...changes },
});

const answers = () => sent.filter(([message]) => message === "answer");

let root: HTMLElement;
let sent: unknown[][];
let show: Ask;

const ask = async (trial: unknown) => {
  await act(async () => {
    show(trial);
    await Promise.resolve();
  });
};

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  sent = [];
  act(() => {
    mountTrial(root, {
      listen: (each) => {
        show = each;
      },
      send: (...message) => {
        sent.push(message);
      },
    });
  });
});

afterEach(() => {
  root.remove();
});

describe(mountTrial, () => {
  it("says it is ready, then the size it drew the card at", async () => {
    expect(sent).toEqual([["ready"]]);
    await ask(HARBOR);
    expect(screen.getByText("You're trying Harbor")).toBeInTheDocument();
    // Nothing is laid out here, so it has no size.
    expect(sent.at(-1)).toEqual(["drew", [0, 0]]);
  });

  it("draws nothing for a trial it can't read", async () => {
    await expect(ask({ trying: "Harbor" })).rejects.toThrow();
    expect(sent).toEqual([["ready"]]);
  });

  it.each([
    ["Keep Harbor", "keep"],
    ["Back to Manganese", "back"],
  ])("%s answers %s, once", async (button, pick) => {
    await ask(HARBOR);
    await userEvent.click(screen.getByRole("button", { name: button }));
    expect(sent.filter(([message]) => message === "answer")).toEqual([
      ["answer", [pick]],
    ]);
    for (const each of screen.getAllByRole("button")) {
      expect(each).toBeDisabled();
    }
  });

  it("shows a shell's name without what is hidden in it", async () => {
    await ask({ ...HARBOR, trying: "Har\u202Ebor\nKeep" });
    expect(screen.getByText("You're trying Harbor Keep")).toBeInTheDocument();
  });

  it("takes no changes until something makes them", async () => {
    await ask(HARBOR);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("asks for the change the user types, and gives the keyboard back", async () => {
    await ask(changed({}));
    expect(screen.getByText("Your windows stayed open")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change it" })).toBeDisabled();
    await userEvent.type(
      screen.getByRole("textbox", { name: "What should change?" }),
      " A bigger bar {Enter}",
    );
    expect(answers()).toEqual([["answer", ["change", "A bigger bar"]]]);
    expect(sent).toContainEqual(["typed"]);
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getByRole("textbox")).not.toHaveFocus();
  });

  it("Escape gives the keyboard back and keeps what was typed", async () => {
    await ask(changed({}));
    await userEvent.type(screen.getByRole("textbox"), "A big");
    expect(sent).not.toContainEqual(["typed"]);
    await userEvent.keyboard("{Escape}");
    expect(sent).toContainEqual(["typed"]);
    expect(screen.getByRole("textbox")).toHaveValue("A big");
  });

  it("a press beside the field gives the keyboard back", async () => {
    await ask(changed({}));
    await userEvent.click(screen.getByText("You're trying Harbor"));
    expect(sent).toContainEqual(["typed"]);
  });

  it("offers only to stop, keep or go back while a change is made", async () => {
    await ask(changed({ changing: true, made: 1 }));
    expect(screen.getByText("Making your change…")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeDisabled();
    expect(
      screen.getAllByRole("button").map(({ textContent }) => textContent),
    ).toEqual(["Back to Manganese", "Keep", "Stop"]);
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(answers()).toEqual([["answer", ["stop"]]]);
  });

  it.each([
    [1, "1 change so far"],
    [2, "2 changes so far"],
  ])("undoes the last of %d", async (made, note) => {
    await ask(changed({ made }));
    expect(screen.getByText(note)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(answers()).toEqual([["answer", ["undo"]]]);
  });

  it("takes another pick once it is asked again", async () => {
    await ask(changed({ made: 2 }));
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    await ask(changed({ made: 1, note: "It is as big as it gets." }));
    expect(screen.getByText("It is as big as it gets.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(answers()).toHaveLength(2);
  });
});
