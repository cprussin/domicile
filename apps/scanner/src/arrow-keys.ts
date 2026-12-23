import type { Point } from "./boxes";

/** How far an arrow key moves something: 1 step, or 10 with Shift. */
export const arrowMove = ({
  key,
  shiftKey,
}: {
  key: string;
  shiftKey: boolean;
}): Point | undefined => {
  const by = ARROWS[key];
  const steps = shiftKey ? 10 : 1;
  return by === undefined ? undefined : { x: by.x * steps, y: by.y * steps };
};

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
};
