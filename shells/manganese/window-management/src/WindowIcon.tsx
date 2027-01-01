import { AppWindowIcon } from "@phosphor-icons/react/dist/ssr/AppWindow";
import { useState } from "react";

import { css, cva } from "../styled-system/css";
import { privateMark } from "./private-mark";

/**
 * The window's icon, or a stand-in when it has none or it does not load, so
 * every title starts in the same place.
 */
export const WindowIcon = ({
  icon,
  isPrivate = false,
  mark,
  tab = false,
}: {
  icon: string | undefined;
  isPrivate?: boolean | undefined;
  /** A color for a dot on its corner, or `undefined` for none. */
  mark?: string | undefined;
  /** On a tab, whose raised fill is `tabOpen`. See `markStyles`. */
  tab?: boolean | undefined;
}) => {
  const [failed, setFailed] = useState(false);
  return (
    <span className={iconStyles} data-icon {...privateMark(isPrivate)}>
      {mark !== undefined && (
        <span
          className={markStyles({ tab })}
          data-mark
          // Inline because the color is the config's, at runtime.
          style={{ backgroundColor: mark }}
        />
      )}
      {icon === undefined || failed ? (
        <AppWindowIcon size={16} />
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveElementInteractions: `onError` is the image failing to load, not an interaction
        <img
          alt=""
          className={iconImageStyles}
          onError={() => {
            setFailed(true);
          }}
          src={icon}
        />
      )}
    </span>
  );
};

// Sized to the title's line, like a browser tab's icon.
const iconStyles = css({
  color: "muted",
  display: "flex",
  flexShrink: 0,
  // Anchors the mark.
  position: "relative",
});

// A dot on the icon's bottom corner, ringed in the bar's raised color so it
// reads on any icon: a tab's `tabOpen`, a window's own bar's `chrome`.
const markStyles = cva({
  base: {
    blockSize: 2,
    borderRadius: "full",
    inlineSize: 2,
    insetBlockEnd: -0.5,
    insetInlineEnd: -0.5,
    position: "absolute",
  },
  variants: {
    tab: {
      false: { boxShadow: "0 0 0 {spacing.0.5} {colors.chrome}" },
      true: { boxShadow: "0 0 0 {spacing.0.5} {colors.tabOpen}" },
    },
  },
});

const iconImageStyles = css({
  blockSize: 4,
  inlineSize: 4,
  objectFit: "contain",
});
