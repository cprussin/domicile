// An open window the launcher offers to switch to. The shell lists them; see
// `launcher-windows.ts` in manganese.

import type { PreviewedWindow } from "@domicile-desktop/sdk/previewed-window";

/** An open window the launcher offers to switch to. */
export type OpenWindow = {
  /** Its icon URL, or `undefined` for a glyph. */
  icon: string | undefined;
  /** The shell's id for it, which `Launch.Switched` names. */
  id: string;
  /** Whether it is a browser page rather than an application's window. */
  isPage: boolean;
  /** Whether it is a private browser window. */
  isPrivate: boolean;
  /**
   * The window its preview draws, or `undefined` for none, such as a page
   * unloaded to save memory, which drawing would load again.
   */
  picture: PreviewedWindow | undefined;
  /**
   * The id of the browser profile its page is in, or `undefined` for none,
   * such as a client's window.
   */
  profile: string | undefined;
  /**
   * What it shows or belongs to, which typing finds it by after its title: a
   * page's site or an application's name. `undefined` for a page with no
   * site, such as a blank one.
   */
  source: string | undefined;
  title: string;
  /** The name of the workspace that holds it. */
  workspace: string;
};
