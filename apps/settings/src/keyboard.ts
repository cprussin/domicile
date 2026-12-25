// The keyboard the desktop types on: the config's, or the computer's where
// the config sets no layout, as the compositor's `system_keyboard.rs` picks.

import type { ConfigDocument, ConfigPath } from "./config-document";
import { valueAt } from "./config-document";
import type { Keymap, Settings } from "./config-schema";
import type { SystemKeyboard } from "./host";

/** How xkb compiles one keymap. */
export type Xkb = Omit<Keymap, "name">;

const KEYBOARD: ConfigPath = ["input", "keyboard"];

/** The fields that say which layout to type on, with xkb's defaults. */
const LAYOUT_DEFAULTS = {
  xkb_layout: "us",
  xkb_model: "",
  xkb_rules: "",
  xkb_variant: "",
} as const;

/** `field`'s default where the config sets another part of a layout. */
export const defaultOf = (field: keyof typeof LAYOUT_DEFAULTS): string =>
  LAYOUT_DEFAULTS[field];

const LAYOUT_FIELDS = [
  "xkb_layout",
  "xkb_model",
  "xkb_rules",
  "xkb_variant",
] as const;

const FIELDS = [...LAYOUT_FIELDS, "xkb_options"] as const;

/**
 * `settings` on the computer's layout, unless `document`, which they were
 * read from, sets one. Any part of a layout is the config's own; options on
 * their own replace only the computer's options.
 */
export const onSystemKeyboard = (
  document: ConfigDocument,
  settings: Settings,
  system: SystemKeyboard | undefined,
): Settings => {
  if (system === undefined || !typesOnSystem(document, system)) {
    return settings;
  } else {
    const { keyboard } = settings.input;
    return {
      ...settings,
      input: {
        ...settings.input,
        keyboard: {
          ...keyboard,
          ...system,
          xkb_options: sets(document, "xkb_options")
            ? keyboard.xkb_options
            : system.xkb_options,
        },
      },
    };
  }
};

/** Whether the desktop types on `system`'s layout with `document`. */
export const typesOnSystem = (
  document: ConfigDocument,
  system: SystemKeyboard | undefined,
): boolean =>
  system !== undefined &&
  !["keymaps", ...LAYOUT_FIELDS].some((field) => sets(document, field));

/**
 * What to write, and where, for the desktop to type on `next`: one field when
 * that is all that changes, else the whole keyboard. A keyboard with no
 * keymaps to switch between, so `document`'s keymaps go.
 */
export const keyboardChange = (
  document: ConfigDocument,
  next: Xkb,
  system: SystemKeyboard | undefined,
): { path: ConfigPath; value: unknown } => {
  const at = (field: string) => valueAt(document, [...KEYBOARD, field]);
  const written = writtenXkb(next, system);
  const [changed, ...more] = [...FIELDS, "keymaps" as const].filter((field) => {
    const value = field === "keymaps" ? undefined : written[field];
    return JSON.stringify(at(field)) !== JSON.stringify(value);
  });
  if (changed !== undefined && changed !== "keymaps" && more.length === 0) {
    return { path: [...KEYBOARD, changed], value: written[changed] };
  } else {
    const repeat = at("repeat");
    return {
      path: KEYBOARD,
      value: { ...(repeat === undefined ? {} : { repeat }), ...written },
    };
  }
};

/**
 * `xkb` typing on `layout`. A variant is of the layout in its place, so it
 * goes when that layout does: xkb refuses `de` with `us`'s `dvp`.
 */
export const onLayout = (xkb: Xkb, layout: string): Xkb => {
  const was = xkb.xkb_layout.split(",");
  const variants = xkb.xkb_variant.split(",");
  return {
    ...xkb,
    xkb_layout: layout,
    xkb_variant: layout
      .split(",")
      .map((name, at) =>
        name.trim() === was[at]?.trim() ? (variants[at] ?? "") : "",
      )
      .join(",")
      .replace(/,+$/u, ""),
  };
};

/** `xkb` as a keymap in the config has it: only what isn't the default. */
export const writtenKeymap = (xkb: Xkb): Partial<Xkb> => ({
  ...Object.fromEntries(
    LAYOUT_FIELDS.filter((field) => xkb[field] !== LAYOUT_DEFAULTS[field]).map(
      (field) => [field, xkb[field]],
    ),
  ),
  ...(xkb.xkb_options.length === 0 ? {} : { xkb_options: xkb.xkb_options }),
});

/**
 * `xkb` as `input.keyboard` has it. A computer with a layout is the default
 * there, so any other layout is written out, even `us`.
 */
const writtenXkb = (
  xkb: Xkb,
  system: SystemKeyboard | undefined,
): Partial<Xkb> => {
  if (system === undefined) {
    return writtenKeymap(xkb);
  } else if (
    LAYOUT_FIELDS.every(
      (field) => xkb[field] === { xkb_rules: "", ...system }[field],
    )
  ) {
    return JSON.stringify(xkb.xkb_options) ===
      JSON.stringify(system.xkb_options)
      ? {}
      : { xkb_options: xkb.xkb_options };
  } else {
    return { ...writtenKeymap(xkb), xkb_layout: xkb.xkb_layout };
  }
};

/** Whether `document` has `field` in its keyboard. */
const sets = (document: ConfigDocument, field: string): boolean =>
  valueAt(document, [...KEYBOARD, field]) !== undefined;
