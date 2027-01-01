// What the host knows a shell window by, to draw it.

import { PreviewedWindow } from "@domicile-desktop/sdk/previewed-window";

import type { ShellWindow } from "./window";
import { browserIdOf, WindowKind } from "./window";

/** The window `System.previewWindow` draws for `window`. */
export const previewedOf = (window: ShellWindow): PreviewedWindow => {
  switch (window.kind) {
    case WindowKind.App:
      return PreviewedWindow.App(window.appId);
    case WindowKind.Browser:
      return PreviewedWindow.Browser(engineWindowOf(window.id));
  }
};

/**
 * Returns the engine's id behind a browser window's window id. Every browser
 * window id is built from one, so a missing id is a wiring bug.
 */
export const engineWindowOf = (id: string): string => {
  const engine = browserIdOf(id);
  if (engine === undefined) {
    throw new Error(`window: ${id} is no browser window of the engine's`);
  } else {
    return engine;
  }
};
