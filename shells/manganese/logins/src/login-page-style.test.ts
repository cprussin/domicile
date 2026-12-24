import { afterEach, describe, expect, it } from "bun:test";

import { loginPageStyle } from "./login-page-style";

afterEach(() => {
  document.body.replaceChildren();
});

/** An element on the page with inline style `css`. */
const drawn = (css: string): HTMLElement => {
  const element = document.createElement("div");
  element.style.cssText = css;
  document.body.append(element);
  return element;
};

describe(loginPageStyle, () => {
  it("draws the page's label and field as the shell's are drawn", () => {
    const style = loginPageStyle({
      field: drawn(
        "background-color: rgb(1, 2, 3); block-size: 36px; outline-color: rgb(4, 5, 6)",
      ),
      label: drawn("color: rgb(7, 8, 9); font-size: 13px"),
    });

    expect(style).toMatch(/input \{[^}]*background-color: rgb\(1, 2, 3\);/);
    expect(style).toMatch(/input:focus \{[^}]*border-color: rgb\(4, 5, 6\);/);
    expect(style).toMatch(/label \{[^}]*color: rgb\(7, 8, 9\);/);
    expect(style).toMatch(/label \{[^}]*font-size: 13px;/);
  });

  it("hides the form's own button, which the panel's presses", () => {
    expect(loginPageStyle({ field: drawn(""), label: drawn("") })).toMatch(
      /button \{[^}]*opacity: 0;/,
    );
  });
});
