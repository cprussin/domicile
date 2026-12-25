import { describe, expect, it } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";

import { ListFilter } from "./ListFilter";

/** The box over a list of three, recording what its keys do. */
const filter = () => {
  const keys: string[] = [];
  const steps: number[] = [];
  render(
    <ListFilter
      aria-label="Fruit"
      autoFocus
      count={3}
      highlighted={0}
      listId="fruit"
      onKeyDown={(event) => {
        keys.push(event.key);
      }}
      onStep={(at) => {
        steps.push(at);
      }}
      scroller={{ current: document.body }}
    />,
  );
  return {
    box: screen.getByRole("combobox", { name: "Fruit" }),
    keys,
    steps,
  };
};

describe(ListFilter, () => {
  it("leaves a key that is already taken, such as a desktop's shortcut", () => {
    const { box, keys, steps } = filter();
    // The engine takes a grabbed chord from the page this way.
    const take = (event: Event) => {
      event.preventDefault();
    };
    globalThis.addEventListener("keydown", take, { capture: true });
    try {
      fireEvent.keyDown(box, { key: "Enter", metaKey: true });
      fireEvent.keyDown(box, { key: "ArrowDown", metaKey: true });
    } finally {
      globalThis.removeEventListener("keydown", take, { capture: true });
    }

    expect(keys).toStrictEqual([]);
    expect(steps).toStrictEqual([]);
  });
});
