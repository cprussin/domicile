// A page's crop and its halves, as the user sees the page: turned.

import type { NewId, Page } from "./documents";
import { cutRecipe } from "./recipe";
import type { FoundArea, PageMaker } from "./scanner-service";

/** Part of a page, in shares of its size as shown. */
export type Part = Pick<FoundArea, "height" | "width" | "x" | "y">;

/** The page's halves, side by side. */
export const HALVES: readonly Part[] = [
  { height: 1, width: 0.5, x: 0, y: 0 },
  { height: 1, width: 0.5, x: 0.5, y: 0 },
];

/** A new page of `part` of `page`, turned as it is. */
export const cutPage = async (
  maker: Pick<PageMaker, "develop">,
  page: Page,
  part: Part,
  { deep, newId }: { deep: boolean; newId: NewId },
): Promise<Page> => {
  const cut = await maker.develop(
    page.path,
    cutRecipe(page.dpi, deep, { area: { angle: 0, ...unturned(part, page) } }),
  );
  return { ...cut.page, dpi: page.dpi, id: newId(), turned: page.turned };
};

/** A page's size as shown. */
export const shownSize = ({
  height,
  turned,
  width,
}: Pick<Page, "height" | "turned" | "width">) =>
  turned % 2 === 0 ? { height, width } : { height: width, width: height };

/** Where `part` of the page as shown is on the page as scanned. */
const unturned = (
  { height, width, x, y }: Part,
  { turned }: Pick<Page, "turned">,
): Part => {
  switch (turned) {
    case 0: {
      return { height, width, x, y };
    }
    case 1: {
      return { height: width, width: height, x: y, y: 1 - x - width };
    }
    case 2: {
      return { height, width, x: 1 - x - width, y: 1 - y - height };
    }
    case 3: {
      return { height: width, width: height, x: 1 - y - height, y: x };
    }
  }
};
