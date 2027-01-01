import { css } from "../../styled-system/css";

/** A button that is a ring around a dot of its color, lit when picked. */
export const swatchStyles = css({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: 0,
  },
  _hover: { borderColor: "muted" },
  "&[data-pressed], &[data-picked]": { borderColor: "foreground" },
  alignItems: "center",
  backgroundColor: "transparent",
  blockSize: 6,
  border: "{spacing.0.5} solid transparent",
  borderRadius: "full",
  cursor: "pointer",
  display: "inline-flex",
  flexShrink: 0,
  inlineSize: 6,
  justifyContent: "center",
  padding: 0,
  transition: "border-color {durations.fast} {easings.default}",
});

/** The dot in a {@link swatchStyles} button. */
export const dotStyles = css({
  blockSize: 3.5,
  borderRadius: "full",
  inlineSize: 3.5,
});
