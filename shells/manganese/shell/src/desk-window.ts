// The shell's windows, as the assistant knows them.

import type { DeskWindow } from "@domicile-desktop/manganese-assistant/desk-window";
import { DeskWindowKind } from "@domicile-desktop/manganese-assistant/desk-window";
import type { ShellWindow } from "@domicile-desktop/manganese-window-management/window";
import {
  appWindowId,
  browserIdOf,
  browserWindowId,
  WindowKind,
} from "@domicile-desktop/manganese-window-management/window";

/** `window`, or `undefined` for a private one, which no agent sees. */
export const deskWindowOf = (window: ShellWindow): DeskWindow | undefined => {
  switch (window.kind) {
    case WindowKind.App: {
      return {
        id: window.appId,
        kind: DeskWindowKind.App,
        title: window.title,
      };
    }
    case WindowKind.Browser: {
      const id = browserIdOf(window.id);
      return window.isPrivate || id === undefined
        ? undefined
        : { id, kind: DeskWindowKind.Browser, title: window.title };
    }
  }
};

/** The shell's id for `window`. */
export const shellIdOf = ({ id, kind }: DeskWindow): string => {
  switch (kind) {
    case DeskWindowKind.App: {
      return appWindowId(id);
    }
    case DeskWindowKind.Browser: {
      return browserWindowId(id);
    }
  }
};
