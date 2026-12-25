import { describe, expect, it } from "bun:test";

import { themeDialogs } from "./dialog-theme";

describe("themeDialogs", () => {
  it("draws the ready-made dialogs in the shell's colors, corners and face", () => {
    themeDialogs({
      accent: "#ffaa00",
      background: "#000000",
      font: "'Commit Mono'",
      foreground: "#ffffff",
      light: false,
      radius: "0",
    });
    const rules = [...document.styleSheets]
      .concat(document.adoptedStyleSheets)
      .flatMap((sheet) => [...sheet.cssRules].map(({ cssText }) => cssText))
      .join("\n");
    expect(rules).toContain("#ffaa00");
    const { dataset, style } = document.documentElement;
    expect(style.getPropertyValue("--desktop-font")).toBe("'Commit Mono'");
    expect(dataset.theme).toBe("dark");
  });
});
