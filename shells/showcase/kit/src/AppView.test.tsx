import { describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { WindowState } from "@domicile-desktop/sdk/window-state";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, render } from "@testing-library/react";

import { AppView } from "./AppView";
import { useDeskState } from "./desk";
import { WindowKind } from "./open-window";

const Shell = ({
  resizing = false,
  seen = true,
  states = [],
}: {
  resizing?: boolean;
  seen?: boolean;
  states?: readonly WindowState[];
}) =>
  useDeskState().windows.map((window) =>
    window.kind === WindowKind.App ? (
      <AppView
        key={window.id}
        place="here"
        resizing={resizing}
        seen={seen}
        states={states}
        window={window}
      />
    ) : undefined,
  );

const shell = (props: Parameters<typeof Shell>[0] = {}) => {
  const fake = new FakeDesktop();
  fake.answer("windows.setStates", () => Ok("set"));
  const drawn = (now: Parameters<typeof Shell>[0]) => (
    <FakeDomicile fake={fake}>
      <Shell {...now} />
    </FakeDomicile>
  );
  const { rerender } = render(drawn(props));
  return {
    calls: (name: string) =>
      fake.calls.filter(([called]) => called === name).map(([, ...of]) => of),
    fake,
    show: (now: Parameters<typeof Shell>[0]) => {
      rerender(drawn(now));
    },
  };
};

const appOf = (id: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(`app[app-id="${id}"]`);
  if (element === null) {
    throw new Error(`no <app> for ${id}`);
  } else {
    return element;
  }
};

describe("AppView", () => {
  it("draws the window, and its popups where the client put them", () => {
    const { fake } = shell();
    act(() => {
      fake.appear("term");
      fake.appear("menu", {
        height: 40,
        parent: "term",
        width: 30,
        x: 10,
        y: 20,
      });
      fake.appear("submenu", {
        height: 5,
        parent: "menu",
        width: 6,
        x: 30,
        y: 1,
      });
    });
    expect(appOf("term")).toBeInTheDocument();
    expect(appOf("menu").parentElement?.style).toMatchObject({
      height: "40px",
      left: "10px",
      top: "20px",
      width: "30px",
    });
    expect(appOf("submenu").parentElement?.style).toMatchObject({
      left: "40px",
      top: "21px",
    });
  });

  it("says where the window is, and that a hidden one is nowhere", () => {
    const { calls, fake, show } = shell();
    act(() => {
      fake.appear("term");
    });
    appOf("term").getBoundingClientRect = () => new DOMRect(5, 6, 70, 80);
    show({ seen: false });
    expect(calls("windows.setBounds").at(-1)).toEqual([
      "term",
      { height: 0, width: 0, x: 0, y: 0 },
    ]);
    show({ seen: true });
    expect(calls("windows.setBounds").at(-1)).toEqual([
      "term",
      { height: 80, width: 70, x: 5, y: 6 },
    ]);
  });

  it("tells the client the states the shell gave its window, once each", () => {
    const { calls, fake, show } = shell({ states: [WindowState.Maximized] });
    act(() => {
      fake.appear("term");
    });
    show({ states: [WindowState.Maximized] });
    show({ states: [] });
    expect(calls("windows.setStates")).toEqual([
      ["term", [WindowState.Maximized]],
      ["term", []],
    ]);
  });

  it("marks a window the user is resizing", () => {
    const { fake } = shell({ resizing: true });
    act(() => {
      fake.appear("term");
    });
    expect(appOf("term")).toHaveAttribute("resizing");
  });
});
