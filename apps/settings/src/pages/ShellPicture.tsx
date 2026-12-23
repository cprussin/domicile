import { css } from "../../styled-system/css";

/** A shell on screen. Decorative: its name and description are beside it. */
export const ShellPicture = () => (
  <span aria-hidden="true" className={frameStyles} data-picture="" />
);

const frameStyles = css({
  aspectRatio: "16 / 10",
  backgroundColor: "fillSubtle",
  border: "1px solid {colors.divider}",
  borderRadius: "lg",
  display: "block",
  inlineSize: "100%",
});
