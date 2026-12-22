import { drawAt } from "@domicile-desktop/test-support/popup-layout";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";

/** What `draw` drew, the topmost last, for happy-dom draws nothing. */
let drawn: readonly HTMLElement[] = [];

/** Has the document find what `draw` draws, and starts it empty. */
export const findDrawn = () => {
  drawn = [];
  document.elementsFromPoint = (x, y) =>
    drawn
      .filter((element) => isAt(element.getBoundingClientRect(), x, y))
      .toReversed();
};

/** Draws `shown`, which is one element, 20 pixels square at `x`. */
export const draw = (shown: ReactElement, x: number): HTMLElement => {
  const element = render(shown).container.firstElementChild;
  if (element instanceof HTMLElement) {
    drawAt(element, { height: 20, width: 20, x, y: 10 });
    drawn = [...drawn, element];
    return element;
  } else {
    throw new Error("draw: rendered no element");
  }
};

const isAt = (box: DOMRect, x: number, y: number) =>
  x >= box.x && x < box.right && y >= box.y && y < box.bottom;
