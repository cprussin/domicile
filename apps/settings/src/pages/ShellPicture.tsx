import type { GalleryShell } from "@domicile-desktop/shell-gallery/gallery-index";
import { DesktopIcon } from "@phosphor-icons/react/dist/ssr/Desktop";

import { css, cx } from "../../styled-system/css";
import { center } from "../../styled-system/patterns";

type Props = {
  /** Undefined until they are taken. */
  pictures: GalleryShell["pictures"];
};

/**
 * A shell on screen, in the desktop's theme. Decorative: its name and
 * description are beside it.
 */
export const ShellPicture = ({ pictures }: Props) => (
  <span aria-hidden="true" className={frameStyles} data-picture="">
    {pictures === undefined ? (
      <span className={missingStyles}>
        <DesktopIcon size={32} />
      </span>
    ) : (
      // Lazy, so the engine fetches only the one that shows.
      <>
        <img
          alt=""
          className={cx(pictureStyles, inDarkStyles)}
          loading="lazy"
          src={pictures.dark}
        />
        <img
          alt=""
          className={cx(pictureStyles, inLightStyles)}
          loading="lazy"
          src={pictures.light}
        />
      </>
    )}
  </span>
);

const frameStyles = css({
  aspectRatio: "16 / 10",
  backgroundColor: "fillSubtle",
  border: "1px solid {colors.divider}",
  borderRadius: "lg",
  display: "block",
  inlineSize: "100%",
  overflow: "hidden",
});

const missingStyles = center({ blockSize: "100%", color: "textFaint" });

const pictureStyles = css({
  blockSize: "100%",
  inlineSize: "100%",
  objectFit: "cover",
});

const inDarkStyles = css({ _light: { display: "none" } });

const inLightStyles = css({ _light: { display: "block" }, display: "none" });
