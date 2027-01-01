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

/** How far from the page's edges the areas at its corners are. */
const EDGE = 4;

/**
 * Selects an area of the desk `page` shows. At each step of the drag, the layer
 * it is drawn on must fill the area, as marks are kept where the layer shows
 * them. Then selects a small area at two corners and nearly all of the desk,
 * whose bar must stay on the page.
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
  return [...problems, ...(await barProblems(page))];
};

const barProblems = async (page: Page): Promise<readonly string[]> => {
  const { height, width } = await page.evaluate(() => ({
    height: window.innerHeight,
    width: window.innerWidth,
  }));
  const [right, bottom] = [width - EDGE, height - EDGE];
  const problems: string[] = [];
  const areas: readonly (readonly [string, Point, Point])[] = [
    ["an area at the top left", [EDGE, EDGE], [60, 40]],
    ["an area at the bottom right", [right, bottom], [right - 60, bottom - 40]],
    ["all of the desk", [width - 1, EDGE], [EDGE, bottom]],
  ];
  for (const [what, from, to] of areas) {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to);
    await page.mouse.up();
    const bar = page.getByRole("toolbar", { name: "Selected area" });
    await bar.waitFor();
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const box = await bar.boundingBox();
    if (
      box === null ||
      box.x < 0 ||
      box.y < 0 ||
      box.x + box.width > width ||
      box.y + box.height > height
    ) {
      problems.push(`the bar of ${what} runs off the page`);
    }
    // Back to no area, so the next drag is not on this one's bar.
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Select on screen" }).click();
  }
  return problems;
};

const describe = (position: Point, size: Point): string =>
  `${size.join("x")} at ${position.join(",")}`;
