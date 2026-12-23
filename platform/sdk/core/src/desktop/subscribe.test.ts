import { describe, expect, it, mock } from "bun:test";

import { on } from "./subscribe";

describe(on, () => {
  const listen = on<{ change: () => void; focuschange: () => void }>({
    change: () => mock(),
    focuschange: () => mock(),
  });

  it("refuses an event the namespace doesn't have, naming those it has", () => {
    // @ts-expect-error `changed` is no event.
    expect(() => listen("changed", mock())).toThrow(
      "no event changed here; there is change, focuschange",
    );
  });
});
