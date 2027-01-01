// What is wrong with an area selected on screen for a screenshot.

import type { Page } from "playwright";

type Point = readonly [number, number];

/** Where an area is dragged from, and through. */
const DRAG: readonly [Point, ...Point[]] = [
  [200, 200],
  [203, 207],
  [411, 302],
  [640, 455],
];

/**
 * Selects an area of the desk `page` shows. At each step of the drag, the layer
 * it is drawn on must fill the area, as marks are kept where the layer shows
 * them.
 */
export const screenshotAreaProblems = async (
  page: Page,
): Promise<readonly string[]> => {
  await page.getByRole("button", { name: "Select on screen" }).click();
  const [from, ...through] = DRAG;
  await page.mouse.move(...from);
  await page.mouse.down();
  const problems: string[] = [];
  for (const to of through) {
    await page.mouse.move(...to);
    const layer = await page
      // Apart from the dialog's, which fades out meanwhile.
      .getByRole("group", { name: "Selected area" })
      .getByRole("application", { name: "Screenshot to mark up" })
      .boundingBox();
    const drawn =
      layer === null
        ? "nowhere"
        : describe([layer.x, layer.y], [layer.width, layer.height]);
    const area = describe(from, [to[0] - from[0], to[1] - from[1]]);
    if (drawn !== area) {
      problems.push(`an area ${area} is drawn on ${drawn}`);
    }
  }
  await page.mouse.up();
  return problems;
};

const describe = (position: Point, size: Point): string =>
  `${size.join("x")} at ${position.join(",")}`;
