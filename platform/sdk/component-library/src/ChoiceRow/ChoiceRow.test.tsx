import { describe, expect, it } from "bun:test";
import { CheckboxGroup } from "@base-ui/react/checkbox-group";
import { loadEmittedStylesheet } from "@domicile-desktop/test-support/emitted-stylesheet";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { CheckboxRow, ChoiceList, RadioRow } from "./ChoiceRow";

// Loads the real stylesheet so computed styles reflect the emitted CSS.
loadEmittedStylesheet(
  document,
  new URL("../../styled-system/styles.css", import.meta.url),
);

describe(RadioRow, () => {
  it("shows its name over its detail, after its icon", () => {
    render(
      <ChoiceList defaultValue="dvp">
        <RadioRow
          detail="English (programmer Dvorak)"
          icon={<svg data-testid="icon" />}
          name="dvp"
          value="dvp"
        />
      </ChoiceList>,
    );

    const row = screen.getByRole("radio", { name: /dvp/ });
    expect(row).toHaveTextContent("dvpEnglish (programmer Dvorak)");
    expect(row).toContainElement(screen.getByTestId("icon"));
  });

  it("draws the picked row's detail brighter than the others'", () => {
    render(
      <ChoiceList defaultValue="dvp">
        <RadioRow detail="Dvorak" icon={undefined} name="dvp" value="dvp" />
        <RadioRow detail="English" icon={undefined} name="us" value="us" />
      </ChoiceList>,
    );

    expect(isBrightened(screen.getByText("Dvorak"))).toBe(true);
    expect(isBrightened(screen.getByText("English"))).toBe(false);
  });

  it("leaves the detail out when it has none", () => {
    render(
      <ChoiceList>
        <RadioRow icon={undefined} name="us" value="us" />
      </ChoiceList>,
    );

    expect(screen.getByRole("radio")).toHaveTextContent(/^us$/);
  });
});

describe(ChoiceList, () => {
  it("picks the row clicked, and only it", async () => {
    const picked: unknown[] = [];
    render(
      <ChoiceList
        aria-label="Keymap"
        defaultValue="dvp"
        onValueChange={(value) => {
          picked.push(value);
        }}
      >
        <RadioRow icon={undefined} name="dvp" value="dvp" />
        <RadioRow icon={undefined} name="us" value="us" />
      </ChoiceList>,
    );
    await userEvent.click(screen.getByRole("radio", { name: "us" }));

    expect(picked).toStrictEqual(["us"]);
    expect(screen.getByRole("radio", { name: "us" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "dvp" })).not.toBeChecked();
  });
});

describe(CheckboxRow, () => {
  it("picks alongside the others in its group", async () => {
    const picked: string[][] = [];
    render(
      <CheckboxGroup
        defaultValue={["left"]}
        onValueChange={(value) => {
          picked.push(value);
        }}
      >
        <CheckboxRow icon={undefined} name="left" value="left" />
        <CheckboxRow icon={undefined} name="right" value="right" />
      </CheckboxGroup>,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: "right" }));

    expect(picked).toStrictEqual([["left", "right"]]);
  });
});

/**
 * Whether a rule mixes more `foreground` into `element`'s text. Read from the
 * rules, since happy-dom computes no `color-mix`.
 */
const isBrightened = (element: Element): boolean =>
  [...document.styleSheets]
    .flatMap(({ cssRules }) => [...cssRules])
    .flatMap((rule) => (rule instanceof CSSMediaRule ? [...rule.cssRules] : []))
    .some(
      (rule) =>
        rule instanceof CSSStyleRule &&
        rule.cssText.includes("[data-detail]") &&
        element.matches(rule.selectorText),
    );
