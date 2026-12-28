import type { GalleryShell } from "@domicile-desktop/shell-gallery/gallery-index";

import { css, cva, cx } from "../../styled-system/css";

type Props = {
  /** Undefined until they are taken. */
  pictures: GalleryShell["pictures"];
  size: "card" | "page";
};

/**
 * A shell on screen, in the page's theme. Decorative: the name and description
 * are beside it.
 */
export const ShellPicture = ({ pictures, size }: Props) =>
  pictures === undefined ? (
    <div aria-hidden="true" className={frameStyles({ size })} />
  ) : (
    // Lazy, so the browser fetches only the one that shows.
    <>
      <img
        alt=""
        className={cx(frameStyles({ size }), inDarkStyles)}
        loading="lazy"
        src={pictures.dark}
      />
      <img
        alt=""
        className={cx(frameStyles({ size }), inLightStyles)}
        loading="lazy"
        src={pictures.light}
      />
    </>
  );

const frameStyles = cva({
  base: {
    aspectRatio: "16 / 10",
    backgroundColor: "card",
    border: "1px solid {colors.border}",
    borderRadius: "xl",
    inlineSize: "100%",
    objectFit: "cover",
  },
  variants: {
    size: { card: {}, page: { marginBlockStart: 8 } },
  },
});

const inDarkStyles = css({ _light: { display: "none" } });

const inLightStyles = css({ _light: { display: "block" }, display: "none" });
