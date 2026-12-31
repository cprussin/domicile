import { describe, expect, it } from "bun:test";
import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";

import { popupDepthOf } from "./placement";
import { WindowMarks } from "./WindowMarks";
import { appWindowId } from "./window";

/** The window the agent works in, and one beside it that is the user's. */
const REPORT = {
  appId: "report",
  depth: 4,
  frame: { height: 300, width: 400, x: 500, y: 40 },
  id: appWindowId("report"),
};
const NOTES = {
  appId: "notes",
  depth: 0,
  frame: { height: 300, width: 400, x: 0, y: 40 },
  id: appWindowId("notes"),
};

const seat = (overrides: Partial<Seat> = {}): Seat => ({
  asking: undefined,
  focused: "report",
  holds: ["report"],
  id: "agent-3",
  name: "Claude Code",
  pointer: undefined,
  taken: [],
  ...overrides,
});

const marks = (overrides: Partial<ComponentProps<typeof WindowMarks>> = {}) => (
  <WindowMarks
    fillsScreen={() => false}
    offered={undefined}
    onShare={() => undefined}
    onStop={() => undefined}
    onStopSharing={() => undefined}
    onTakeOver={() => undefined}
    seats={[]}
    shared={new Set()}
    windows={[NOTES, REPORT]}
    {...overrides}
  />
);

const agentRing = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-agent-ring]");
const sharedRing = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-shared-ring]");

const fadeOut = (element: Element) => {
  // happy-dom's `TransitionEvent` drops `propertyName`.
  const event = new Event("transitionend", { bubbles: true });
  Object.defineProperty(event, "propertyName", { value: "opacity" });
  fireEvent(element, event);
};

describe("WindowMarks", () => {
  it("draws nothing around a window nobody shares or drives", () => {
    const { container } = render(marks());

    expect(container.childElementCount).toBe(0);
  });

  it("draws nothing for a window that isn't on screen", () => {
    const { container } = render(
      marks({
        seats: [seat({ holds: ["elsewhere"], taken: ["gone"] })],
        shared: new Set([appWindowId("elsewhere")]),
      }),
    );

    expect(container.childElementCount).toBe(0);
  });

  it("draws the marks over their window, under the next window up", () => {
    const { container } = render(marks({ seats: [seat()] }));

    const box = agentRing(container)?.parentElement;
    expect(box?.style.zIndex).toBe(popupDepthOf(REPORT.depth).toString());
    expect(box?.style.insetInlineStart).toBe("500px");
    expect(box?.style.inlineSize).toBe("400px");
  });

  describe("a shared window", () => {
    it("is ringed and tagged", () => {
      const { container } = render(marks({ shared: new Set([NOTES.id]) }));

      expect(sharedRing(container)?.getAttribute("data-shared-ring")).toBe(
        NOTES.id,
      );
      expect(screen.getByRole("group", { name: "Shared" })).toBeInTheDocument();
      expect(agentRing(container)).toBeNull();
    });

    it("stops being shared from its tag", async () => {
      const stopped = await new Promise<string>((resolve) => {
        render(marks({ onStopSharing: resolve, shared: new Set([NOTES.id]) }));
        void userEvent.click(
          screen.getByRole("button", { name: "Stop sharing" }),
        );
      });

      expect(stopped).toBe(NOTES.id);
    });

    it("fades its marks out once the share ends, then drops them", () => {
      const { container, rerender } = render(
        marks({ shared: new Set([NOTES.id]) }),
      );

      rerender(marks());
      const ring = sharedRing(container);
      expect(ring?.hasAttribute("data-leaving")).toBe(true);
      expect(screen.getByRole("group", { name: "Shared" })).toHaveAttribute(
        "inert",
      );

      if (ring !== null) {
        fadeOut(ring);
      }
      expect(container.childElementCount).toBe(0);
    });
  });

  describe("the window offered in place of the one shared", () => {
    const offer = () =>
      screen.queryByRole("button", { name: "Share this window" });

    it("is shared from its button, and has no ring", async () => {
      const chosen = await new Promise<string>((resolve) => {
        const { container } = render(
          marks({
            offered: REPORT.id,
            onShare: resolve,
            shared: new Set([NOTES.id]),
          }),
        );
        expect(container.querySelectorAll("[data-shared-ring]")).toHaveLength(
          1,
        );
        void userEvent.click(
          screen.getByRole("button", { name: "Share this window" }),
        );
      });

      expect(chosen).toBe(REPORT.id);
    });

    it("has no button once it is the one shared", () => {
      render(marks({ offered: NOTES.id, shared: new Set([NOTES.id]) }));

      expect(offer()).toBeNull();
    });

    it("fades its button out once the user leaves it", () => {
      const { container, rerender } = render(
        marks({ offered: NOTES.id, shared: new Set([REPORT.id]) }),
      );

      rerender(marks({ offered: undefined, shared: new Set([REPORT.id]) }));
      const leaving = container.querySelector("[data-tone][data-leaving]");
      expect(leaving?.hasAttribute("inert")).toBe(true);

      if (leaving !== null) {
        fadeOut(leaving);
      }
      expect(offer()).toBeNull();
    });
  });

  describe("a window an agent works in", () => {
    it("is ringed and tagged with the agent's name", () => {
      const { container } = render(marks({ seats: [seat()] }));

      expect(agentRing(container)?.getAttribute("data-agent-ring")).toBe(
        "report",
      );
      expect(screen.getByRole("group", { name: "Claude Code" })).toBeVisible();
      expect(container.querySelectorAll("[data-agent-ring]")).toHaveLength(1);
    });

    it("is taken from the agent from its tag", async () => {
      const taken = await new Promise<unknown>((resolve) => {
        render(marks({ onTakeOver: resolve, seats: [seat()] }));
        void userEvent.click(
          screen.getByRole("button", { name: "Take over from Claude Code" }),
        );
      });

      expect(taken).toBe(REPORT);
    });

    it("ends its agent's session from its tag", async () => {
      const stopped = await new Promise<string>((resolve) => {
        render(marks({ onStop: resolve, seats: [seat()] }));
        void userEvent.click(
          screen.getByRole("button", { name: "Stop Claude Code" }),
        );
      });

      expect(stopped).toBe("agent-3");
    });

    // The amber banner under the bar has them.
    it("turns amber in place once the user takes it, without the buttons", () => {
      const { container, rerender } = render(marks({ seats: [seat()] }));
      const before = agentRing(container);

      rerender(marks({ seats: [seat({ holds: [], taken: ["report"] })] }));

      expect(agentRing(container)).toBe(before);
      expect(before?.hasAttribute("data-paused")).toBe(true);
      const tag = screen.getByRole("group", { name: "Claude Code · Paused" });
      expect(within(tag).queryByRole("button")).toBeNull();
    });

    it("fades its marks out once the agent lets go, then drops them", () => {
      const { container, rerender } = render(marks({ seats: [seat()] }));

      rerender(marks({ seats: [seat({ holds: [] })] }));
      const ring = agentRing(container);
      expect(ring?.hasAttribute("data-leaving")).toBe(true);

      if (ring !== null) {
        fadeOut(ring);
      }
      expect(container.childElementCount).toBe(0);
    });
  });

  // The violet banner has the buttons.
  it("names an agent asking for a window, without buttons", () => {
    render(
      marks({
        seats: [seat({ asking: { why: "", window: "notes" }, holds: [] })],
      }),
    );

    const tag = screen.getByRole("group", { name: "Claude Code · Asking" });
    expect(within(tag).queryByRole("button")).toBeNull();
  });

  it("draws both marks on a window shared and driven, the agent's outside", () => {
    const { container } = render(
      marks({ seats: [seat()], shared: new Set([REPORT.id]) }),
    );

    expect(agentRing(container)?.hasAttribute("data-outer")).toBe(true);
    expect(sharedRing(container)?.parentElement).toBe(
      agentRing(container)?.parentElement ?? null,
    );
    expect(
      screen.getAllByRole("group").map((tag) => tag.getAttribute("aria-label")),
    ).toStrictEqual(["Shared", "Claude Code"]);
  });

  // Around it is off the screen.
  it("draws inside a window that fills the screen", () => {
    const { container } = render(
      marks({
        fillsScreen: (id) => id === NOTES.id,
        shared: new Set([NOTES.id, REPORT.id]),
      }),
    );

    expect(
      [...container.children].map((box) => box.hasAttribute("data-inside")),
    ).toStrictEqual([true, false]);
  });
});
