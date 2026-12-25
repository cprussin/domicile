import { beforeEach, describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { fakeScreen } from "@domicile-desktop/showcase-kit/fake-screen";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { Desktop } from "./Desktop";

beforeEach(() => {
  localStorage.clear();
  // happy-dom lays nothing out, so nothing is anywhere.
  document.elementsFromPoint = () => [];
  document.documentElement.setPointerCapture = () => undefined;
});

const desk = () => {
  const fake = new FakeDesktop();
  fake.answer("windows.setStates", () => Ok("set"));
  fake.answer("apps.installed", () => Ok([]));
  render(
    <FakeDomicile fake={fake}>
      <Desktop />
    </FakeDomicile>,
  );
  act(() => {
    fake.set({
      browser: { windows: [] },
      displays: { list: [fakeScreen()] },
      notifications: { list: [] },
      windows: { focused: undefined },
    });
    fake.emit("windows.focuschange");
  });
  return {
    called: (name: string) =>
      fake.calls
        .filter(([called]) => called === name)
        .map(([, first]) => first),
    fake,
    open: (appId: string) => {
      act(() => {
        fake.appear(appId, { height: 300, title: appId, width: 400 });
      });
      return screen.getByRole("region", { name: appId });
    },
  };
};

/** Drags the title of `window` by `dx`, `dy`. */
const drag = (window: HTMLElement, dx: number, dy: number) => {
  const title = window.querySelector("header");
  if (title === null) {
    throw new Error("the window has no title bar");
  }
  const at = (x: number, y: number) => ({
    button: 0,
    clientX: x,
    clientY: y,
    pointerId: 1,
  });
  fireEvent.pointerDown(title, at(100, 50));
  fireEvent.pointerMove(title, at(100 + dx, 50 + dy));
  fireEvent.pointerUp(title, at(100 + dx, 50 + dy));
};

describe("Desktop", () => {
  it("draws nothing until there is a screen", () => {
    render(
      <FakeDomicile fake={new FakeDesktop()}>
        <Desktop />
      </FakeDomicile>,
    );
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("opens an app in front, with the keyboard", () => {
    const { called, open } = desk();
    open("one");
    const two = open("two");
    expect(two.dataset.active).toBe("true");
    expect(Number(two.style.zIndex)).toBeGreaterThan(
      Number(screen.getByRole("region", { name: "one" }).style.zIndex),
    );
    expect(called("windows.focus")).toEqual(["one", "two"]);
  });

  it("moves a window by its title", () => {
    const { open } = desk();
    const one = open("one");
    const { left, top } = one.style;
    drag(one, 40, 30);
    expect(Number.parseInt(one.style.left)).toBe(Number.parseInt(left) + 40);
    expect(Number.parseInt(one.style.top)).toBe(Number.parseInt(top) + 30);
  });

  it("brings a window along when its monitor goes", () => {
    const { fake, open } = desk();
    const list = [fakeScreen(), fakeScreen({ name: "B", x: 1440 })];
    act(() => {
      fake.set({ displays: { list } });
    });
    const one = open("one");
    drag(one, 1500, 0);
    const there = one.style.left;
    act(() => {
      fake.set({ displays: { list: [fakeScreen()] } });
    });
    expect(Number.parseInt(one.style.left)).toBeLessThan(1440);
    act(() => {
      fake.set({ displays: { list } });
    });
    expect(one.style.left).toBe(there);
  });

  it("rolls a window up on two presses of its title, and down again", () => {
    const { open } = desk();
    const one = open("one");
    const title = one.querySelector("header");
    if (title !== null) {
      fireEvent.doubleClick(title);
    }
    expect(one.style.height).toBe("32px");
    if (title !== null) {
      fireEvent.doubleClick(title);
    }
    expect(one.style.height).toBe("334px");
  });

  it("closes a window dropped on the Trash", () => {
    const { called, open } = desk();
    const one = open("one");
    const trash = screen.getByRole("button", { name: "Trash" });
    document.elementsFromPoint = () => [trash];
    drag(one, 400, 300);
    expect(called("windows.close")).toEqual(["one"]);
  });

  it("fills the screen for an app that asks, over the menu bar", () => {
    const { fake, open } = desk();
    const one = open("one");
    act(() => {
      fake.press("Meta+f");
    });
    expect(one.style.height).toBe("900px");
    expect(one.querySelector("header")).toBeNull();
  });

  it("changes how apps are drawn from the View menu, and keeps it", () => {
    desk();
    fireEvent.pointerDown(screen.getByRole("button", { name: "View" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Color" }));
    expect(document.querySelector(".desk")).toHaveAttribute(
      "data-shades",
      "color",
    );
    expect(localStorage.getItem("stipple.look.v1")).toContain("color");
  });

  it("finds a page by its address", () => {
    const { called, fake } = desk();
    act(() => {
      fake.press("Meta+d");
    });
    const field = screen.getByLabelText("Find");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "nixos.org" } });
    fireEvent.submit(field);
    expect(called("browser.open")).toEqual(["https://nixos.org"]);
    expect(screen.queryByLabelText("Find")).toBeNull();
  });

  it("puts up a notification, and keeps it with the letters", () => {
    const { called, fake } = desk();
    act(() => {
      fake.set({
        notifications: {
          list: [
            {
              actions: [{ key: "go", label: "Leave now" }],
              appName: "Calendar",
              body: "",
              browserWindow: undefined,
              clickable: false,
              icon: undefined,
              id: 4,
              summary: "The ferry leaves in 20 minutes.",
              time: 1,
              timeoutMs: 0,
              urgency: "normal",
            },
          ],
        },
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Leave now" }));
    expect(called("notifications.invoke")).toEqual([4]);
    fireEvent.click(screen.getByRole("button", { name: "Put away" }));
    expect(screen.queryByText("The ferry leaves in 20 minutes.")).toBeNull();
    fireEvent.doubleClick(screen.getByRole("button", { name: "Letters (1)" }));
    expect(screen.getByText("The ferry leaves in 20 minutes.")).toBeVisible();
  });

  it("covers the desk while it is locked", () => {
    const { fake } = desk();
    act(() => {
      fake.set({ session: { locked: true } });
    });
    expect(screen.getByLabelText("Passphrase")).toBeVisible();
  });
});
