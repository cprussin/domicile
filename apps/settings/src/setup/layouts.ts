// The keyboard layouts setup offers by name. The Keyboard page takes any other
// of xkb's.

import type { Xkb } from "../keyboard";

/** A layout, by what a person calls it. */
export type Layout = Pick<Xkb, "xkb_layout" | "xkb_variant"> & {
  name: string;
};

const layout = (name: string, xkb_layout: string, xkb_variant = "") => ({
  name,
  xkb_layout,
  xkb_variant,
});

/** The most used first, so the first few suit most people. */
export const LAYOUTS: readonly Layout[] = [
  layout("English (US)", "us"),
  layout("English (UK)", "gb"),
  layout("German", "de"),
  layout("French (AZERTY)", "fr"),
  layout("Spanish", "es"),
  layout("Spanish (Latin America)", "latam"),
  layout("Portuguese", "pt"),
  layout("Portuguese (Brazil)", "br"),
  layout("Italian", "it"),
  layout("Dutch", "nl"),
  layout("Belgian", "be"),
  layout("Swiss German", "ch"),
  layout("Swiss French", "ch", "fr"),
  layout("Canadian French", "ca"),
  layout("Danish", "dk"),
  layout("Norwegian", "no"),
  layout("Swedish", "se"),
  layout("Finnish", "fi"),
  layout("Icelandic", "is"),
  layout("Polish", "pl"),
  layout("Czech", "cz"),
  layout("Slovak", "sk"),
  layout("Hungarian", "hu"),
  layout("Romanian", "ro"),
  layout("Turkish", "tr"),
  layout("Greek", "gr"),
  layout("Russian", "ru"),
  layout("Ukrainian", "ua"),
  layout("Hebrew", "il"),
  layout("Arabic", "ara"),
  layout("Japanese", "jp"),
  layout("Korean", "kr"),
  layout("English (US, international)", "us", "intl"),
  layout("English (Dvorak)", "us", "dvorak"),
  layout("English (Programmer Dvorak)", "us", "dvp"),
  layout("English (Colemak)", "us", "colemak"),
];

/** `xkb`'s layout and variant in one word, `us:dvp`. */
export const layoutId = ({
  xkb_layout,
  xkb_variant,
}: Pick<Xkb, "xkb_layout" | "xkb_variant">): string =>
  `${xkb_layout}:${xkb_variant}`;

/** `xkb`'s layout by name, with xkb's own word for a part with none here. */
export const layoutOf = (xkb: Xkb): Layout => {
  const named = (variant: string) =>
    LAYOUTS.find(
      (known) => layoutId(known) === layoutId({ ...xkb, xkb_variant: variant }),
    );
  const base = named("")?.name ?? xkb.xkb_layout;
  return (
    named(xkb.xkb_variant) ??
    layout(
      xkb.xkb_variant === "" ? base : `${base} (${xkb.xkb_variant})`,
      xkb.xkb_layout,
      xkb.xkb_variant,
    )
  );
};
