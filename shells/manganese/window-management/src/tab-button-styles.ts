import { css } from "../styled-system/css";

/**
 * On the element around a bar's or strip's buttons, to keep them inside the
 * bar, which is shorter than the library's small button.
 */
export const tabButtonStyles = css({
  "& button": { blockSize: 6, borderRadius: "sm", minBlockSize: 6 },
});
