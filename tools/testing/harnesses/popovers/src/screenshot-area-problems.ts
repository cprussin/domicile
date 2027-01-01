// What is wrong with an area selected on screen for a screenshot.

import type { Locator, Page } from "playwright";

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
 * them. Then selects a small area at two corners and nearly all of the desk, and
 * drags the panel of its buttons past the corners: it must stay on the page.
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
  return [...problems, ...(await panelProblems(page))];
};

const panelProblems = async (page: Page): Promise<readonly string[]> => {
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
  const places: readonly (readonly [string, Point])[] = [
    ["left at the bottom", [0, 0]],
    ["dragged to the top left", [-width, -height]],
    ["dragged to the bottom right", [2 * width, 2 * height]],
  ];
  for (const [what, from, to] of areas) {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to);
    await page.mouse.up();
    const panel = page.getByRole("toolbar", { name: "Selected area" });
    for (const [where, by] of places) {
      const held = await boxOf(page, panel);
      // On its edge, where it has no buttons.
      const grip: Point = [held.x + held.width / 2, held.y + 4];
      await page.mouse.move(...grip);
      await page.mouse.down();
      await page.mouse.move(grip[0] + by[0], grip[1] + by[1]);
      await page.mouse.up();
      const box = await boxOf(page, panel);
      if (
        box.x < 0 ||
        box.y < 0 ||
        box.x + box.width > width ||
        box.y + box.height > height
      ) {
        problems.push(`the panel of ${what}, ${where}, runs off the page`);
      }
      if (by[0] !== 0 && box.x === held.x) {
        problems.push(`the panel of ${what} is not ${where}`);
      }
    }
    // Back to no area, so the next drag is not on this one's panel.
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Select on screen" }).click();
  }
  return problems;
};

/** Where `panel` rests. */
const boxOf = async (page: Page, panel: Locator): Promise<Box> => {
  await panel.waitFor();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const box = await panel.boundingBox();
  if (box === null) {
    throw new Error("the panel of an area is not drawn");
  } else {
    return box;
  }
};

type Box = { height: number; width: number; x: number; y: number };

const describe = (position: Point, size: Point): string =>
  `${size.join("x")} at ${position.join(",")}`;
