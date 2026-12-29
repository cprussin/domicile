import { afterEach, describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLayoutEffect } from "react";

import { Slider } from "../Slider/Slider";
import { STYLED } from "../styled-root";
import { standaloneThemeSource } from "../ThemeSwitch/standalone-theme-source";
import { ThemeSwitch } from "../ThemeSwitch/ThemeSwitch";
import { Provider } from "./Provider";

describe(Provider, () => {
  afterEach(() => {
    document.documentElement.removeAttribute("dir");
  });

  it.each([
    ["ltr", 51],
    ["rtl", 49],
  ] as const)(
    "reads %s: Right moves a slider to %i",
    async (direction, moved) => {
      const values: number[] = [];
      render(
        <Provider direction={direction} theme={standaloneThemeSource()}>
          <Slider
            label="Volume"
            max={100}
            min={0}
            onValueChange={(value) => values.push(value)}
            value={50}
          />
        </Provider>,
      );
      expect(document.documentElement.dir).toBe(direction);
      screen.getByRole("slider").focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(values).toEqual([moved]);
    },
  );

  it("styles the whole page while it is mounted, before anything measures it", () => {
    let measured: boolean | undefined;
    const Measures = () => {
      useLayoutEffect(() => {
        measured = document.documentElement.hasAttribute(STYLED);
      }, []);
      return undefined;
    };
    const { unmount } = render(
      <Provider theme={standaloneThemeSource()}>
        <Measures />
      </Provider>,
    );
    expect(measured).toBe(true);
    unmount();
    expect(document.documentElement.hasAttribute(STYLED)).toBe(false);
  });

  it("keeps the direction the document has", () => {
    document.documentElement.dir = "rtl";
    render(
      <Provider theme={standaloneThemeSource()}>
        <span />
      </Provider>,
    );
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("renders its children", () => {
    render(
      <Provider theme={standaloneThemeSource()}>
        <span data-testid="child">hi</span>
      </Provider>,
    );
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  it("supplies the theme context, so a ThemeSwitch resolves it", () => {
    // `ThemeSwitch` reads the theme context and throws without a provider, so
    // its button rendering proves the Provider supplied that context.
    render(
      <Provider theme={standaloneThemeSource()}>
        <ThemeSwitch />
      </Provider>,
    );
    expect(screen.getByRole("button")).toBeInTheDocument();
  });
});
