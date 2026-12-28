/** The attribute the prebuilt stylesheet's page rules look for. */
export const STYLED = "data-domicile-styled";

/**
 * Props for the root of what a component draws outside its parent, such as a
 * popup. The prebuilt stylesheet resets and colors only what is in one, so a
 * shell that mounts a dialog keeps its own page's look. `Provider` marks the
 * whole page.
 */
export const STYLED_ROOT = { [STYLED]: "" } as const;
