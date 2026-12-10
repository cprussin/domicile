import { describe, expect, it } from "bun:test";
import type { ElementAtPoint } from "@domicile-desktop/sdk/desktop/browser";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PickMode } from "./PickMode";

const save: ElementAtPoint = {
  ancestors: [],
  box: { height: 32.4, width: 120, x: 10.6, y: 20 },
  selectors: ["#save", "body > button:nth-of-type(1)"],
  tag: "button",
};

/** An `elementAt` the test answers by hand, read by read. */
const answeredByHand = () => {
  const reads: {
    answer: (element: ElementAtPoint | undefined) => void;
    x: number;
    y: number;
  }[] = [];
  const elementAt = (x: number, y: number) => {
    const read = Promise.withResolvers<ElementAtPoint | undefined>();
    reads.push({ answer: read.resolve, x, y });
    return read.promise;
  };
  return { elementAt, reads };
};

const renderMode = ({
  copy = () => Promise.resolve(),
  elementAt = () => Promise.resolve(undefined),
  onClose = () => undefined,
}: {
  copy?: (text: string) => Promise<void>;
  elementAt?: (x: number, y: number) => Promise<ElementAtPoint | undefined>;
  onClose?: () => void;
}) =>
  render(
    <PickMode
      address="https://example.com/settings?token=abc#top"
      copy={copy}
      elementAt={elementAt}
      onClose={onClose}
      window="7"
    />,
  );

/** The cover over the page, which takes the pointer. */
const cover = (): Element => {
  const element = screen.getByRole("dialog", {
    name: "Pick elements",
  }).firstElementChild;
  if (element === null) {
    throw new Error("test: the pick mode drew no cover");
  } else {
    return element;
  }
};

const note = (): HTMLElement =>
  screen.getByRole("textbox", { name: "Note" });

describe("PickMode", () => {
  it("outlines and names the element under the pointer", async () => {
    const { elementAt, reads } = answeredByHand();
    renderMode({ elementAt });

    fireEvent.pointerMove(cover(), { clientX: 15, clientY: 25 });
    await act(async () => {
      reads[0]?.answer(save);
    });

    expect(screen.getByText("button #save")).toBeInTheDocument();
  });

  // Answers never land out of order: a move during a read waits for it, and
  // only the latest of those is read next.
  it("reads one point at a time, and then only the latest", async () => {
    const { elementAt, reads } = answeredByHand();
    renderMode({ elementAt });

    fireEvent.pointerMove(cover(), { clientX: 1, clientY: 1 });
    fireEvent.pointerMove(cover(), { clientX: 2, clientY: 2 });
    fireEvent.pointerMove(cover(), { clientX: 3, clientY: 3 });
    await act(async () => {
      reads[0]?.answer(save);
    });

    expect(reads.map(({ x, y }) => [x, y])).toStrictEqual([
      [1, 1],
      [3, 3],
    ]);
  });

  it("outlines nothing when a read lands after the pointer left", async () => {
    const { elementAt, reads } = answeredByHand();
    renderMode({ elementAt });

    fireEvent.pointerMove(cover(), { clientX: 15, clientY: 25 });
    fireEvent.pointerLeave(cover());
    await act(async () => {
      reads[0]?.answer(save);
    });

    expect(screen.queryByText("button #save")).not.toBeInTheDocument();
  });

  it("picks a clicked element, and takes it out on a second click", async () => {
    renderMode({ elementAt: () => Promise.resolve(save) });

    await userEvent.click(cover());
    expect(await screen.findByRole("listitem")).toHaveTextContent(
      "1. button #save",
    );
    await userEvent.click(cover());

    await waitFor(() => {
      expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
    });
  });

  it("copies nothing until something is picked", () => {
    renderMode({});

    expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
  });

  it("copies the page, the window, the note and the picks", async () => {
    const copied = Promise.withResolvers<string>();
    renderMode({
      copy: (text) => {
        copied.resolve(text);
        return Promise.resolve();
      },
      elementAt: () => Promise.resolve(save),
    });

    await userEvent.click(cover());
    await screen.findByRole("listitem");
    await userEvent.type(note(), "Make it bigger");
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(await copied.promise).toBe(
      [
        "Page: https://example.com/settings",
        "Window: 7",
        "Note: Make it bigger",
        "",
        "1. button #save at 11,20 size 120x32",
      ].join("\n"),
    );
  });

  it("leaves on Escape and on Done", async () => {
    const closes: string[] = [];
    renderMode({
      onClose: () => {
        closes.push("close");
      },
    });

    await userEvent.type(note(), "{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(closes).toStrictEqual(["close", "close"]);
  });
});
