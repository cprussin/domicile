import { describe, expect, it } from "bun:test";

import { followReducedMotion } from "./reduced-motion";

describe(followReducedMotion, () => {
  it("marks the page while reduced motion is asked for", () => {
    const listeners = new Set<(event: { matches: boolean }) => void>();
    const root = document.createElement("html");
    const stop = followReducedMotion(
      {
        addEventListener: (_type, listener) => listeners.add(listener),
        matches: true,
        removeEventListener: (_type, listener) => listeners.delete(listener),
      },
      root,
    );
    expect(root).toHaveAttribute("data-reduced-motion");
    for (const listener of listeners) {
      listener({ matches: false });
    }
    expect(root).not.toHaveAttribute("data-reduced-motion");
    stop();
    expect(listeners.size).toBe(0);
  });
});
