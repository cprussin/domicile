import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";

import { useCardDrag } from "./useCardDrag";

type Size = { height: number; width: number };

type Props = {
  /** The card's height. */
  height?: number;
  page?: Size;
};

/**
 * A card 200 wide at the bottom right of a page, by default 500 by 400, 10
 * pixels in.
 */
const Dragged = ({
  height = 100,
  page = { height: 400, width: 500 },
}: Props) => {
  const card = useRef<HTMLElement>(null);
  const { grip, offset } = useCardDrag(card);
  return (
    <section
      aria-label="Card"
      ref={(element) => {
        card.current = element;
        if (element !== null) {
          element.getBoundingClientRect = () =>
            new DOMRect(
              page.width - 210 + offset.x,
              page.height - 10 - height + offset.y,
              200,
              height,
            );
          Object.defineProperty(element, "offsetParent", {
            configurable: true,
            value: {
              getBoundingClientRect: () =>
                new DOMRect(0, 0, page.width, page.height),
            },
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
  const { ResizeObserver: Original } = globalThis;
  /** What hears of each size observed. */
  let observers: (() => void)[] = [];

  beforeEach(() => {
    observers = [];
    Object.assign(globalThis, {
      ResizeObserver: class {
        constructor(private readonly heard: () => void) {}
        observe() {
          observers.push(this.heard);
        }
        disconnect() {
          observers = observers.filter((heard) => heard !== this.heard);
        }
      },
    });
  });

  afterEach(() => {
    Object.assign(globalThis, { ResizeObserver: Original });
  });

  const resized = () => {
    act(() => {
      for (const heard of observers) {
        heard();
      }
    });
  };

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

  it("keeps the card inside the page as it grows", () => {
    const { rerender } = render(<Dragged />);
    press(screen.getByTestId("grip"), 300, 300);
    move(300, -900);
    fireEvent.lostPointerCapture(screen.getByTestId("grip"));
    expect(offset()).toBe("0 -290");
    rerender(<Dragged height={150} />);
    resized();
    expect(offset()).toBe("0 -240");
  });

  it("keeps the card inside the page as the page narrows", () => {
    const { rerender } = render(<Dragged />);
    press(screen.getByTestId("grip"), 300, 300);
    move(-900, 300);
    fireEvent.lostPointerCapture(screen.getByTestId("grip"));
    expect(offset()).toBe("-290 0");
    rerender(<Dragged page={{ height: 400, width: 300 }} />);
    resized();
    expect(offset()).toBe("-90 0");
  });
});
