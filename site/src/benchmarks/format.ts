import type { Desktop, Measure } from "./compare";

/** Each desktop by name, Domicile first. */
export const DESKTOPS: readonly { id: Desktop; name: string }[] = [
  { id: "domicile", name: "Domicile" },
  { id: "gnome", name: "GNOME" },
  { id: "hyprland", name: "Hyprland" },
  { id: "plasma", name: "Plasma" },
  { id: "sway", name: "Sway" },
];

/** `value` in `unit`, as the page prints it: "1.34 s", "2,100 MiB". */
export const formatValue = (value: number, unit: Measure["unit"]): string =>
  `${value.toLocaleString("en-US", { maximumFractionDigits: DIGITS[unit] })} ${unit}`;

const DIGITS: Readonly<Record<Measure["unit"], number>> = {
  MiB: 0,
  ms: 1,
  s: 2,
};
