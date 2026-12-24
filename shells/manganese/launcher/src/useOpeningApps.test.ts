import { describe, expect, it } from "bun:test";
import { act, renderHook } from "@testing-library/react";

import type { DesktopEntry, FoundApps } from "./found-apps";
import { useOpeningApps } from "./useOpeningApps";

const EDITOR: DesktopEntry = {
  command: ["gedit"],
  comment: "",
  icon: undefined,
  id: "gedit.desktop",
  name: "Text Editor",
  preview: undefined,
};

const PAINT: DesktopEntry = {
  command: ["paint"],
  comment: "",
  icon: undefined,
  id: "paint.desktop",
  name: "Paint",
  preview: undefined,
};

/** The opening rows, answered in whatever order a test says. */
const host = () => {
  const asked: { settle: (found: FoundApps) => void }[] = [];
  const opening = () =>
    new Promise<FoundApps>((settle) => {
      asked.push({ settle });
    });
  const rereads: { settle: () => void }[] = [];
  const reread = () =>
    new Promise<void>((settle) => {
      rereads.push({ settle });
    });
  return {
    answers: async (
      at: number,
      apps: readonly DesktopEntry[],
    ): Promise<void> => {
      const asking = asked[at];
      if (asking === undefined) {
        throw new Error(`nothing was asked at ${at.toString()}`);
      } else {
        await act(async () => {
          asking.settle({ apps, bookmarks: [] });
          await Promise.resolve();
        });
      }
    },
    apps: { opening, reread },
    asked: () => asked.length,
    reread: () => rereads.length,
  };
};

describe("useOpeningApps", () => {
  it("asks for the opening rows while the launcher is shut, and has its answer", async () => {
    const machine = host();
    const { result } = renderHook(() =>
      useOpeningApps(machine.apps, { locked: false, open: false }),
    );

    expect(machine.asked()).toBe(1);
    expect(result.current).toStrictEqual({ apps: [], bookmarks: [] });

    await machine.answers(0, [EDITOR]);

    expect(result.current).toStrictEqual({ apps: [EDITOR], bookmarks: [] });
  });

  it("keeps the opening rows as the launcher opens, and asks again as it shuts", () => {
    const machine = host();
    const { rerender } = renderHook(
      ({ open }) => useOpeningApps(machine.apps, { locked: false, open }),
      { initialProps: { open: false } },
    );

    rerender({ open: true });
    expect(machine.asked()).toBe(1);

    rerender({ open: false });
    expect(machine.asked()).toBe(2);
  });

  // An app installed since it last shut is found the first time it opens.
  it("rereads what is installed as the launcher opens", () => {
    const machine = host();
    const { rerender } = renderHook(
      ({ open }) => useOpeningApps(machine.apps, { locked: false, open }),
      { initialProps: { open: false } },
    );
    expect(machine.reread()).toBe(0);

    rerender({ open: true });

    expect(machine.reread()).toBe(1);
  });

  // The desktop refuses to read while locked.
  it("asks nothing while the desktop is locked, and asks once it unlocks", () => {
    const machine = host();
    const { rerender } = renderHook(
      ({ locked, open }) => useOpeningApps(machine.apps, { locked, open }),
      { initialProps: { locked: true, open: false } },
    );
    rerender({ locked: true, open: true });
    expect([machine.asked(), machine.reread()]).toStrictEqual([0, 0]);

    rerender({ locked: false, open: false });

    expect(machine.asked()).toBe(1);
  });

  it("keeps the latest answer when an older one arrives after it", async () => {
    const machine = host();
    const { rerender, result } = renderHook(
      ({ open }) => useOpeningApps(machine.apps, { locked: false, open }),
      { initialProps: { open: false } },
    );
    rerender({ open: true });
    rerender({ open: false });

    await machine.answers(1, [PAINT]);
    await machine.answers(0, [EDITOR]);

    expect(result.current).toStrictEqual({ apps: [PAINT], bookmarks: [] });
  });

  it("keeps an answer that arrives after the launcher has opened", async () => {
    const machine = host();
    const { rerender, result } = renderHook(
      ({ open }) => useOpeningApps(machine.apps, { locked: false, open }),
      { initialProps: { open: false } },
    );
    rerender({ open: true });

    await machine.answers(0, [EDITOR]);

    expect(result.current).toStrictEqual({ apps: [EDITOR], bookmarks: [] });
  });
});
