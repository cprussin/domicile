// An open window the launcher offers to switch to. The shell lists them; see
// `launcher-windows.ts` in manganese.

/** An open window the launcher offers to switch to. */
export type OpenWindow = {
  /** Its icon URL, or `undefined` for a glyph. */
  icon: string | undefined;
  /** The shell's id for it, which `Launch.Switched` names. */
  id: string;
  /**
   * A browser window's site; `undefined` for a client's window or a blank
   * page.
   */
  site: string | undefined;
  title: string;
  /** The name of the workspace that holds it. */
  workspace: string;
};
