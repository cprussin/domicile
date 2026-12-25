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

const desk = (screens = [fakeScreen()]) => {
  const fake = new FakeDesktop();
  fake.answer("windows.setStates", () => Ok("set"));
  fake.answer("apps.installed", () => Ok([]));
  fake.answer("files.readText", () => Ok(""));
  render(
    <FakeDomicile fake={fake}>
      <Desktop />
    </FakeDomicile>,
  );
  act(() => {
    fake.set({
      browser: { windows: [] },
      displays: { list: screens },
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
    open: (id: string) => {
      act(() => {
        fake.appear(id, { height: 300, title: id, width: 400 });
      });
      return pane(id);
    },
    press: (chord: string) => {
      act(() => {
        fake.press(chord);
      });
    },
  };
};

const pane = (id: string): HTMLElement =>
  screen.getByRole("region", { name: id });

const left = (id: string) => Number.parseInt(pane(id).style.left);
const width = (id: string) => Number.parseInt(pane(id).style.width);

describe("Desktop", () => {
  it("lists its keys while a session is empty", () => {
    const { open } = desk();
    expect(screen.getByText("super+enter")).toBeVisible();
    open("one");
    expect(screen.queryByText("super+enter")).toBeNull();
  });

  it("gives half of the pane in use to a new window", () => {
    const { open } = desk();
    open("one");
    const whole = width("one");
    open("two");
    expect(width("one")).toBeLessThan(whole);
    expect(left("two")).toBe(left("one") + width("one"));
    expect(pane("two").dataset.active).toBe("true");
  });

  it("moves between panes, and moves the panes", () => {
    const { called, open, press } = desk();
    open("one");
    open("two");
    press("Meta+h");
    expect(pane("one").dataset.active).toBe("true");
    expect(called("windows.focus").at(-1)).toBe("one");
    press("Shift+Meta+l");
    expect(left("one")).toBeGreaterThan(left("two"));
  });

  it("resizes a pane from the keyboard", () => {
    const { open, press } = desk();
    open("one");
    open("two");
    const before = width("one");
    press("Meta+h");
    press("Ctrl+Meta+l");
    expect(width("one")).toBe(before + 36);
  });

  it("fills the screen with the pane in use, and gives it back", () => {
    const { open, press } = desk();
    open("one");
    const whole = width("one");
    open("two");
    press("Meta+z");
    expect(width("two")).toBe(whole);
    expect(screen.getByText("[zoomed]")).toBeVisible();
    press("Meta+z");
    expect(width("two")).toBeLessThan(whole);
  });

  it("sends a pane to another session, and goes there", () => {
    const { open, press } = desk();
    open("one");
    open("two");
    press("Ctrl+Meta+2");
    expect(pane("one").dataset.active).toBe("true");
    expect(screen.queryByRole("region", { name: "two" })).toBeNull();
    press("Meta+2");
    expect(pane("two")).toBeVisible();
    expect(pane("two").dataset.active).toBe("true");
  });

  it("goes to the next screen where there is no pane that way", () => {
    const { open, press } = desk([
      fakeScreen(),
      { ...fakeScreen(), name: "right", x: 1440 },
    ]);
    open("one");
    press("Meta+l");
    open("two");
    expect(left("two")).toBeGreaterThanOrEqual(1440);
    press("Meta+h");
    expect(pane("one").dataset.active).toBe("true");
  });

  it("runs a command typed at the prompt", () => {
    const { press } = desk();
    press("Meta+d");
    const field = screen.getByLabelText("Run");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "palette green" } });
    fireEvent.submit(field);
    expect(screen.queryByLabelText("Run")).toBeNull();
    expect(localStorage.getItem("nightjar.look.v1")).toContain("green");
  });

  it("shows what the desk is using in a pane of its own", () => {
    const { open, press } = desk();
    open("one");
    const whole = width("one");
    press("Meta+t");
    expect(width("one")).toBeLessThan(whole);
    press("Meta+t");
    expect(width("one")).toBe(whole);
  });

  it("covers the desk while it is locked", () => {
    const { fake } = desk();
    act(() => {
      fake.set({ session: { locked: true } });
    });
    expect(screen.getByLabelText("Passphrase")).toBeVisible();
  });
});
