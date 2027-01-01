import type { Pair, Region } from "./region";
import { clamp, overlap } from "./region";

/** Between the panel and its screen's bottom, where it starts. */
const INSET = 24;

/** The least from the panel to its screen's edges once it is dragged. */
const GAP = 8;

/** The middle of the panel's bottom edge on `screen`, before it is dragged. */
export const panelFoot = ({ position, size }: Region): Pair => [
  position[0] + size[0] / 2,
  position[1] + size[1] - INSET,
];

/** The widest the panel gets on `screen`. */
export const panelRoom = (screen: Region): number => screen.size[0] - 2 * GAP;

/** How far a panel sized `size` goes, dragged `by`: it stays on `screen`. */
export const panelShift = (by: Pair, size: Pair, screen: Region): Pair => {
  const aside = (panelRoom(screen) - size[0]) / 2;
  return [
    clamp(by[0], -aside, aside),
    clamp(by[1], GAP + INSET + size[1] - screen.size[1], INSET - GAP),
  ];
};

/** The screen of `screens` with most of `area`, if any has some of it. */
export const screenOf = (
  area: Region,
  screens: readonly Region[],
): Region | undefined =>
  screens
    .map((screen) => ({ screen, shared: sizeOf(overlap(area, screen)) }))
    .filter(({ shared }) => shared > 0)
    .sort((a, b) => b.shared - a.shared)[0]?.screen;

const sizeOf = (region: Region | undefined): number =>
  region === undefined ? 0 : region.size[0] * region.size[1];
