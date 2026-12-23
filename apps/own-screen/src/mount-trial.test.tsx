import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Ask } from "./mount-page";
import { mountTrial } from "./mount-trial";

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
    await ask({ backTo: "Manganese", trying: "Harbor" });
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
    await ask({ backTo: "Manganese", trying: "Harbor" });
    await userEvent.click(screen.getByRole("button", { name: button }));
    expect(sent.filter(([message]) => message === "answer")).toEqual([
      ["answer", [pick]],
    ]);
    for (const each of screen.getAllByRole("button")) {
      expect(each).toBeDisabled();
    }
  });

  it("shows a shell's name without what is hidden in it", async () => {
    await ask({ backTo: "Manganese", trying: "Har\u202Ebor\nKeep" });
    expect(screen.getByText("You're trying Harbor Keep")).toBeInTheDocument();
  });
});
