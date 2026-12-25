import { afterEach, describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { act, within } from "@testing-library/react";

import { useDomicile } from "./domicile-provider";
import { mount } from "./mount";
import { useFocusedWindow } from "./windows";

const Focused = () => <p>{useDomicile().windows.focused ?? "the shell"}</p>;

const Broken = () => {
  throw new Error("no wallpaper");
};

const BrokenByFocus = () =>
  useFocusedWindow() === undefined ? <p>the shell</p> : <Broken />;

const roots: HTMLElement[] = [];

/** A root on the page, as Domicile hands `Shell` one. */
const pageRoot = () => {
  const root = document.createElement("div");
  document.body.append(root);
  roots.push(root);
  return root;
};

afterEach(() => {
  for (const root of roots.splice(0)) {
    root.remove();
  }
});

describe("mount", () => {
  it("draws the app with the desktop it is handed, before returning", () => {
    const fake = new FakeDesktop();
    fake.set({ windows: { focused: "term" } });
    const root = pageRoot();

    // The page draws nothing until `Shell` returns, so the app must be in it
    // by then.
    act(() => {
      mount(Focused)(root, fake.domicile);
      expect(within(root).getByText("term")).toBeInTheDocument();
    });
  });

  it("draws in an element of its own, keeping what `root` already holds", () => {
    const root = pageRoot();
    const report = document.createElement("pre");
    root.append(report);

    act(() => {
      mount(Focused)(root, new FakeDesktop().domicile);
    });

    expect(root.firstElementChild).toBe(report);
    expect(within(root).getByText("the shell")).toBeInTheDocument();
  });

  it("lays the app out as if drawn in `root`, which sizes it", () => {
    const root = pageRoot();

    act(() => {
      mount(Focused)(root, new FakeDesktop().domicile);
    });

    expect(root.lastElementChild).toHaveStyle({ display: "contents" });
  });

  it("throws what the app throws while first drawn, and says so on screen", () => {
    // React logs the error the boundary caught; that is the failure under test.
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    const root = pageRoot();

    // Domicile goes back to the shell before one whose `Shell` throws.
    act(() => {
      expect(() => {
        mount(Broken)(root, new FakeDesktop().domicile);
      }).toThrow("no wallpaper");
    });

    expect(within(root).getByRole("alert")).toHaveTextContent(
      "Something went wrong",
    );
    expect(within(root).getByText("no wallpaper")).toBeInTheDocument();
    logged.mockRestore();
  });

  it("says the app stopped working when it throws later", () => {
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    const fake = new FakeDesktop();
    const root = pageRoot();
    act(() => {
      mount(BrokenByFocus)(root, fake.domicile);
    });

    act(() => {
      fake.set({ windows: { focused: "term" } });
    });

    expect(within(root).getByRole("alert")).toHaveTextContent("no wallpaper");
    logged.mockRestore();
  });
});
