import type { ReactNode } from "react";

import { css } from "../../styled-system/css";
import { hstack } from "../../styled-system/patterns";
import type { ExtendProps } from "../extend-props";
import "../stylesheet";

type Props = ExtendProps<
  "button",
  {
    /** Whether the window shows what this goes to. */
    current: boolean;
    icon: ReactNode;
  }
>;

/** A place to go in an app's sidebar: an icon, then its name on one line. */
export const NavItem = ({ children, current, icon, ...props }: Props) => (
  <button
    type="button"
    {...props}
    aria-current={current ? "page" : undefined}
    className={itemStyles}
  >
    {icon}
    <span className={nameStyles}>{children}</span>
  </button>
);

const itemStyles = hstack({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
  "& svg": { color: "muted", flexShrink: 0 },
  "&[aria-current=page]": {
    backgroundColor: "accentTint",
    fontWeight: "medium",
  },
  "&[aria-current=page] svg": { color: "accent" },
  backgroundColor: { _hover: "fillSubtle", base: "transparent" },
  blockSize: 8.5,
  borderRadius: "lg",
  borderStyle: "none",
  color: "foreground",
  cursor: "pointer",
  font: "inherit",
  fontSize: "ui",
  gap: 2.5,
  inlineSize: "100%",
  paddingInline: 2.5,
  textAlign: "start",
});

const nameStyles = css({
  minInlineSize: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
