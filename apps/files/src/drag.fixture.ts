import { expect } from "bun:test";
import { createEvent, fireEvent } from "@testing-library/react";

import { carry } from "./drag";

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

/** Holds dragged files over each of `over` in turn. */
export const dragThrough = (over: readonly Element[]) => {
  const dataTransfer = { ...dragData(), types: ["Files"] };
  for (const each of over) {
    fireEvent.dragOver(each, { dataTransfer });
  }
};

/** Drops `files` from another app on `to`, and says whether it took them. */
export const dropFiles = (to: Element, files: readonly File[]): boolean => {
  const dataTransfer = { ...dragData(), files, types: ["Files"] };
  // Let go of as soon as it gets there, a drag has no `dragover`.
  const takes = !fireEvent.dragEnter(to, { dataTransfer });
  expect(to.hasAttribute("data-dropping")).toBe(takes);
  fireEvent.drop(to, { dataTransfer });
  expect(to.hasAttribute("data-dropping")).toBe(false);
  return takes;
};

/**
 * Drops the files at `paths` from another app's window on `to`. The browser
 * gives `files` themselves too, and leaves out paths that are not UTF-8.
 */
export const dropFromAnotherApp = (
  to: Element,
  paths: readonly string[],
  files: readonly File[] = [],
) => {
  const dataTransfer = dragData();
  carry(dataTransfer, { cut: false, paths: [...paths] });
  const held = {
    ...dataTransfer,
    files,
    types: ["Files", ...dataTransfer.types],
  };
  const over = createEvent.dragOver(to, { dataTransfer: held });
  fireEvent(to, over);
  expect(over).toHaveProperty("dataTransfer.dropEffect", "copy");
  fireEvent.drop(to, { dataTransfer: held });
};

/** Drags the pinned folder `from` onto `to`. */
export const dragPin = (from: Element, to: Element) => {
  const dataTransfer = dragData();
  fireEvent.dragStart(from, { dataTransfer });
  expect(fireEvent.dragEnter(to, { dataTransfer })).toBe(false);
  expect(to.closest("[data-moving]")).not.toBeNull();
  fireEvent.drop(to, { dataTransfer });
  expect(to.closest("[data-moving]")).toBeNull();
};
