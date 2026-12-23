import { describe, expect, it } from "bun:test";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import {
  SERVED_ACCENT,
  SERVED_BACKGROUND,
  styledAppHost,
} from "@domicile-desktop/test-support/recorded-requests";
import { act, within } from "@testing-library/react";

import icon from "../icons/settings.svg";
import { main } from "./index";

describe(main, () => {
  it("mounts the app into its root, names the window, gives it the app's icon and starts the settings host", async () => {
    const { calls, host } = styledAppHost();
    const root = document.createElement("div");
    document.body.append(root);
    await act(async () => {
      await main(root, appDesktop(host));
    });
    expect(document.title).toBe("Settings");
    expect(
      document.head.querySelector('link[rel="icon"]')?.getAttribute("href"),
    ).toBe(icon);
    expect(
      within(root).getByRole("button", { name: "Appearance" }),
    ).toBeInTheDocument();
    expect(calls).toContainEqual(
      expect.objectContaining({
        argv: ["domicile-app-host"],
        call: "spawn",
        stdin: true,
      }),
    );
    root.remove();
  });

  it("draws nothing until it has the desktop's accent, contrast, motion and theme", async () => {
    const { host } = styledAppHost();
    const root = document.createElement("div");
    document.body.append(root);
    await act(async () => {
      const mounted = main(root, appDesktop(host));
      expect(root.childElementCount).toBe(0);
      await mounted;
    });
    expect(
      within(root).getByRole("button", { name: "Appearance" }),
    ).toBeInTheDocument();
    const page = document.documentElement;
    expect(page.getAttribute("style")).toContain(SERVED_ACCENT);
    expect(page.getAttribute("data-contrast")).toBe("high");
    expect(page.hasAttribute("data-reduced-motion")).toBe(true);
    const overrides = document.head.querySelector<HTMLStyleElement>(
      "style[data-theme-overrides]",
    )?.sheet;
    expect(
      Array.from(overrides?.cssRules ?? [], (rule) => rule.cssText).join(" "),
    ).toContain(SERVED_BACKGROUND);
    root.remove();
  });
});
