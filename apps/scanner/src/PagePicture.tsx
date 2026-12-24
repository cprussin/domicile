import { usePictureUrl } from "@domicile-desktop/sdk-component-library/usePictureUrl";

import { css } from "../styled-system/css";
import type { Page } from "./documents";
import type { PageFiles } from "./page-files";

type Props = {
  files: PageFiles;
  page: Page;
  /** The picture to show, once it is made. */
  path: string | undefined;
  label?: string | undefined;
};

/** A page as large as fits its box, which must be a size container. */
export const PagePicture = ({ files, label = "", page, path }: Props) => {
  const url = usePictureUrl(files, path);
  const onSide = page.turned % 2 === 1;
  const shape = {
    aspectRatio: `${String(page.width)} / ${String(page.height)}`,
    // Whichever of the box's sides the page's own meets first.
    inlineSize: `min(${onSide ? "100cqh" : "100cqw"}, ${onSide ? "100cqw" : "100cqh"} * ${String(page.width / page.height)})`,
    rotate: `${String(page.turned * 90)}deg`,
  };
  return url === undefined ? (
    <span className={waitingStyles} style={shape} />
  ) : (
    <img
      alt={label}
      className={pictureStyles}
      draggable={false}
      src={url}
      style={shape}
    />
  );
};

const waitingStyles = css({
  backgroundColor: "fill",
  borderRadius: "xs",
  display: "block",
});

const pictureStyles = css({
  borderRadius: "xs",
  boxShadow: "0 0 0 1px {colors.divider}",
  display: "block",
  maxInlineSize: "none",
  transition: "rotate {durations.normal} {easings.out}",
});
