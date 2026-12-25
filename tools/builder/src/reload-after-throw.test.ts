import { describe, expect, it } from "bun:test";

import { reloadAfterThrow } from "./reload-after-throw";

/** The page's side: update listeners, and how often it reloaded. */
const page = () => {
  const listeners: (() => void)[] = [];
  let reloads = 0;
  return {
    onUpdate: (listener: () => void) => {
      listeners.push(listener);
    },
    reload: () => {
      reloads += 1;
    },
    reloads: () => reloads,
    update: () => {
      for (const listener of listeners) {
        listener();
      }
    },
  };
};

describe("reloadAfterThrow", () => {
  it("reloads the page on the update after the shell threw, and still throws", () => {
    const { onUpdate, reload, reloads, update } = page();
    const Shell = reloadAfterThrow(
      () => {
        throw new Error("no wallpaper");
      },
      onUpdate,
      reload,
    );

    expect(() => Shell?.()).toThrow("no wallpaper");
    expect(reloads()).toBe(0);
    update();
    expect(reloads()).toBe(1);
  });

  it("leaves updates to a shell that ran, passing on what it takes and returns", () => {
    const { onUpdate, reload, reloads, update } = page();
    const Shell = reloadAfterThrow(
      (root: string) => `drawn in ${root}`,
      onUpdate,
      reload,
    );

    expect(Shell?.("the page")).toBe("drawn in the page");
    update();
    expect(reloads()).toBe(0);
  });

  // The engine says the module has no `Shell` only if it exports none.
  it("makes no shell of a missing export", () => {
    const { onUpdate, reload } = page();

    expect(reloadAfterThrow(undefined, onUpdate, reload)).toBeUndefined();
  });
});
