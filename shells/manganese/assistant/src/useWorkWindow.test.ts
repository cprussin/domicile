import { describe, expect, it } from "bun:test";
import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { renderHook } from "@testing-library/react";
import { DeskWindowKind } from "./desk-window";
import { useWorkWindow } from "./useWorkWindow";

const window = (id: string) => ({ id, kind: DeskWindowKind.App, title: id });

const seat = (name: string, seat: Partial<Seat>): Seat => ({
  asking: undefined,
  focused: undefined,
  holds: [],
  id: `agent-${name}`,
  name,
  pointer: undefined,
  taken: [],
  ...seat,
});

describe(useWorkWindow, () => {
  it("is where the assistant's keyboard is, or what it took last, and stays once it let go", () => {
    const windows = [window("mail"), window("calendar"), window("editor")];
    const { result, rerender } = renderHook(
      ({ open, seats }: { open: typeof windows; seats: readonly Seat[] }) =>
        useWorkWindow(open, seats),
      {
        initialProps: {
          open: windows,
          seats: [seat("Another agent", { focused: "editor" })],
        },
      },
    );
    expect(result.current).toBeUndefined();
    rerender({
      open: windows,
      seats: [seat("Assistant", { holds: ["calendar", "mail"] })],
    });
    expect(result.current?.id).toBe("mail");
    rerender({
      open: windows,
      seats: [seat("Assistant", { focused: "calendar", holds: ["mail"] })],
    });
    expect(result.current?.id).toBe("calendar");
    rerender({ open: windows, seats: [] });
    expect(result.current?.id).toBe("calendar");
    rerender({ open: [window("mail")], seats: [] });
    expect(result.current).toBeUndefined();
  });
});
