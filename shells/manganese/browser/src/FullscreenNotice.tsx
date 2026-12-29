import { useEffect, useState } from "react";

import { css } from "../styled-system/css";

type Props = {
  /** The page's site, such as `video.example`. */
  site: string;
};

/**
 * Says whose page fills the screen and how to leave, as Chrome does: with no
 * address bar, the page could pass for the desktop. Mount it as the page goes
 * fullscreen; it hides itself after a few seconds.
 *
 * Ignores the pointer, so the page under it stays clickable.
 */
export const FullscreenNotice = ({ site }: Props) => {
  const [up, setUp] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setUp(false);
    }, SHOWN_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  return up ? (
    <div className={placeStyles}>
      <p className={noticeStyles} role="status">
        {`${site} is full screen. Press Esc to exit.`}
      </p>
    </div>
  ) : undefined;
};

const SHOWN_MS = 5000;

const placeStyles = css({
  display: "flex",
  insetBlockStart: 10,
  insetInline: 4,
  justifyContent: "center",
  pointerEvents: "none",
  position: "absolute",
});

// Wraps a long site rather than cutting off its end, which names its owner.
const noticeStyles = css({
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "lg",
  boxShadow: "lifted",
  color: "foreground",
  fontSize: "md",
  margin: 0,
  overflowWrap: "anywhere",
  paddingBlock: 3,
  paddingInline: 5,
});
