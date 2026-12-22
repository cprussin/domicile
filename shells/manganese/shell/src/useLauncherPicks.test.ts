import { describe, expect, it } from "bun:test";
import { Launch } from "@domicile-desktop/manganese-launcher/launch";
import { act, renderHook } from "@testing-library/react";

import { useLauncherPicks } from "./useLauncherPicks";

const EDITOR = Launch.Ran(["gedit"]);
const PAINT = Launch.Ran(["paint"]);

/** The hook under a launcher that is open, with what it launched. */
const opened = () => {
  const launched: Launch[] = [];
  const launch = (pick: Launch) => {
    launched.push(pick);
  };
  const { rerender, result } = renderHook(
    ({ open }) => useLauncherPicks(open, launch),
    { initialProps: { open: true } },
  );
  return {
    asks: () => result.current.asks,
    closed: () => {
      act(() => {
        result.current.launchPicks();
      });
    },
    launched,
    pick: (pick: Launch) => {
      act(() => {
        result.current.picked(pick);
      });
    },
    setOpen: (open: boolean) => {
      rerender({ open });
    },
  };
};

describe("useLauncherPicks", () => {
  it("launches the pick of each opening once the launcher closes, in order, once", () => {
    const { closed, launched, pick, setOpen } = opened();

    // Reopened before it finished closing on the first pick.
    pick(EDITOR);
    setOpen(false);
    setOpen(true);
    pick(PAINT);
    setOpen(false);
    expect(launched).toEqual([]);

    closed();
    closed();
    expect(launched).toEqual([EDITOR, PAINT]);
  });

  // The rows still take a press while the launcher fades out.
  it("launches a row pressed twice, as by a double click, once", () => {
    const { closed, launched, pick, setOpen } = opened();

    pick(EDITOR);
    setOpen(false);
    pick(EDITOR);
    closed();

    expect(launched).toEqual([EDITOR]);
  });

  // No window may take the keyboard between the launcher and that dialog.
  it("says it asks what to open a file with until the launcher closes", () => {
    const { asks, closed, pick, setOpen } = opened();

    pick(EDITOR);
    expect(asks()).toBe(false);
    pick(Launch.OpenedWith("Art/drawing.kra"));
    setOpen(false);
    expect(asks()).toBe(true);

    closed();
    expect(asks()).toBe(false);
  });
});
