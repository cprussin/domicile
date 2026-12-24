import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";

import { useCardDrag } from "./useCardDrag";

/** A card at the bottom right of a page 500 by 400, 10 pixels in. */
const Dragged = () => {
  const card = useRef<HTMLElement>(null);
  const { grip, offset } = useCardDrag(card);
  return (
    <section
      aria-label="Card"
      ref={(element) => {
        card.current = element;
        if (element !== null) {
          element.getBoundingClientRect = () =>
            new DOMRect(290 + offset.x, 290 + offset.y, 200, 100);
          Object.defineProperty(element, "offsetParent", {
            configurable: true,
            value: { getBoundingClientRect: () => new DOMRect(0, 0, 500, 400) },
          });
        }
      }}
      style={{ translate: `${offset.x.toString()} ${offset.y.toString()}` }}
    >
      <header {...grip} data-testid="grip">
        <button type="button">Close</button>
      </header>
    </section>
  );
};

const offset = () => screen.getByRole("region").style.translate;

const press = (element: HTMLElement, x: number, y: number) => {
  fireEvent.pointerDown(element, { button: 0, clientX: x, clientY: y });
};

const move = (x: number, y: number) => {
  fireEvent.pointerMove(screen.getByTestId("grip"), { clientX: x, clientY: y });
};

describe("useCardDrag", () => {
  it("moves the card with the pointer until it is let go", () => {
    render(<Dragged />);
    move(100, 100);
    expect(offset()).toBe("0 0");
    press(screen.getByTestId("grip"), 300, 300);
    move(250, 280);
    expect(offset()).toBe("-50 -20");
    fireEvent.lostPointerCapture(screen.getByTestId("grip"));
    move(100, 100);
    expect(offset()).toBe("-50 -20");
  });

  it("keeps the card inside the page, from wherever it is", () => {
    render(<Dragged />);
    press(screen.getByTestId("grip"), 300, 300);
    move(900, -900);
    expect(offset()).toBe("10 -290");
    fireEvent.lostPointerCapture(screen.getByTestId("grip"));
    press(screen.getByTestId("grip"), 310, 10);
    move(-900, 900);
    expect(offset()).toBe("-290 10");
  });

  it("leaves a press on a button in the grip to the button", () => {
    render(<Dragged />);
    press(screen.getByRole("button"), 300, 300);
    move(250, 280);
    expect(offset()).toBe("0 0");
  });
});
