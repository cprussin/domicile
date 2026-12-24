import type { MessageBoxOptions } from "./message-boxes.ts";

/** Electron's `AboutPanelOptionsOptions`, those it shows on Linux. */
export type AboutPanel = {
  readonly applicationName?: string;
  readonly applicationVersion?: string;
  readonly copyright?: string;
  readonly authors?: readonly string[];
  readonly website?: string;
  /** Electron's `iconPath` and macOS's `credits` and `version`: not shown. */
  readonly [unshown: string]: unknown;
};

/** The message box that stands for Electron's about panel of `app`. */
export const aboutBox = (
  app: { readonly name: string; readonly version: string },
  panel: AboutPanel,
): MessageBoxOptions => ({
  buttons: ["Close"],
  detail: [
    `Version ${panel.applicationVersion ?? app.version}`,
    panel.copyright,
    panel.website,
    ...(panel.authors ?? []),
  ]
    .filter((line) => line !== undefined && line !== "")
    .join("\n"),
  message: panel.applicationName ?? app.name,
  title: "About",
  type: "info",
});
