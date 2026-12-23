import { expect } from "bun:test";
import { createEvent, fireEvent } from "@testing-library/react";

/** A drag's data, as the browser keeps it from start to drop. */
const dragData = () => {
  const held = new Map<string, string>();
  return {
    dropEffect: "none",
    effectAllowed: "all",
    getData: (type: string) => held.get(type) ?? "",
    setData: (type: string, value: string) => {
      held.set(type, value);
    },
    get types() {
      return [...held.keys()];
    },
  };
};

/** Drags `from` onto `to`. */
export const drag = (from: Element, to: Element, ctrlKey = false) => {
  const dataTransfer = dragData();
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragOver(to, { dataTransfer });
  expect(to.hasAttribute("data-dropping")).toBe(true);
  // happy-dom has no DragEvent, so the key is set by hand.
  const drop = createEvent.drop(to, { dataTransfer });
  Object.defineProperty(drop, "ctrlKey", { value: ctrlKey });
  fireEvent(to, drop);
  expect(to.hasAttribute("data-dropping")).toBe(false);
};

/** Drags the pinned folder `from` onto `to`. */
export const dragPin = (from: Element, to: Element) => {
  const dataTransfer = dragData();
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragOver(to, { dataTransfer });
  expect(to.closest("[data-moving]")).not.toBeNull();
  fireEvent.drop(to, { dataTransfer });
  expect(to.closest("[data-moving]")).toBeNull();
};
