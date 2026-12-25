import type { BrowserContext, Page } from "@playwright/test";
import { chromium } from "@playwright/test";
import type { AppWindow } from "./app-window.ts";
import { appWindow } from "./app-window.ts";
import { openDebugPipe } from "./debug-pipe.ts";
import type { Domicile } from "./domicile.ts";
import { domicile as installed } from "./domicile.ts";
import type { Waiting } from "./elements.ts";
import { launchApp } from "./launch.ts";
import { isShellAddress } from "./shell-address.ts";
import { nativeWindows } from "./windows.ts";

export type { AppWindow } from "./app-window.ts";
export type { ByRole, ElementLocator, Waiting } from "./elements.ts";

export type DeskOptions = {
  /** What the desktop calls the script when it asks about it. */
  readonly name?: string;
  /**
   * Drive the shell's own page too, as {@link Desk.shell}. Refused while a
   * private window is open, and one that opens ends the script: that page shows
   * its address.
   */
  readonly shell?: boolean;
  /**
   * Drive the browser windows the script didn't open too, the user's own.
   * Playwright's test runner saves the text of any page it knows when a test
   * fails, and its pictures and traces when set to.
   */
  readonly everyWindow?: boolean;
};

/** A running Domicile desktop, driven until it is closed. */
export type Desk = {
  /** The browser: every page the script has, whatever its profile. */
  readonly context: BrowserContext;
  /** The shell's own page, when {@link DeskOptions.shell} asked for it. */
  readonly shell: Page | undefined;
  /**
   * The browser windows the script opened, or all of them with
   * {@link DeskOptions.everyWindow}, but never a private one. A dialog in one
   * it didn't open is left to the user, and no listener hears of it.
   */
  readonly pages: () => Page[];
  /** Opens a browser window at `url`, without taking the user's focus. */
  readonly open: (url: string) => Promise<Page>;
  /** The native windows open now. */
  readonly windows: () => Promise<AppWindow[]>;
  /**
   * Starts a program and returns the window it opens, which works without
   * taking the user's focus.
   */
  readonly launch: (
    command: readonly [program: string, ...args: string[]],
    options?: Waiting,
  ) => Promise<AppWindow>;
  /** Saves a PNG of every monitor, with private windows blacked out. */
  readonly screenshot: (options: { readonly path: string }) => Promise<void>;
  /** Lets go of the desktop. Windows the script opened stay open. */
  readonly close: () => Promise<void>;
  readonly [Symbol.asyncDispose]: () => Promise<void>;
};

/**
 * Asks the user to let this script drive the desktop it runs on, and connects
 * once they do.
 */
export const connectDesk = (options?: DeskOptions): Promise<Desk> =>
  connectDeskThrough(installed, options);

/** {@link connectDesk}, through any `domicile`. */
export const connectDeskThrough = async (
  domicile: Domicile,
  { everyWindow = false, name = "Playwright", shell = false }: DeskOptions = {},
): Promise<Desk> => {
  const { seat, transport } = await openDebugPipe(domicile, {
    everyWindow,
    name,
    shell,
  });
  // The windows are the user's own: Playwright's defaults would change their
  // downloads and color scheme.
  const browser = await chromium.connectOverCDP(transport, {
    noDefaults: true,
  });
  const [context] = browser.contexts();
  if (context === undefined) {
    throw new Error("Playwright found no browser on the desktop");
  }
  const close = () => browser.close();
  return {
    close,
    context,
    launch: (command, options) => launchApp(seat, command, options),
    open: async (url) => {
      const page = await context.newPage();
      await page.goto(url);
      return page;
    },
    pages: () => context.pages().filter((page) => !isShell(page)),
    screenshot: async ({ path }) => {
      await domicile.run([
        "screenshot",
        "--fit",
        String(WHOLE),
        "--hide-private",
        path,
      ]);
    },
    shell: context.pages().find(isShell),
    windows: async () =>
      (await nativeWindows(domicile)).map(({ id }) => appWindow(seat, id)),
    [Symbol.asyncDispose]: close,
  };
};

/** Wider than any desk, so a screenshot is never shrunk. */
const WHOLE = 65_535;

const isShell = (page: Page): boolean => isShellAddress(page.url());
