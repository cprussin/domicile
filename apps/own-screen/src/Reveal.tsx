import type { ReactNode } from "react";

import { css } from "../styled-system/css";

type Props = { children: ReactNode; shown: boolean };

/** Opens and closes its children, easing their height. */
export const Reveal = ({ children, shown }: Props) => (
  <div
    aria-hidden={!shown}
    className={revealStyles}
    data-shown={shown ? "" : undefined}
    inert={!shown}
  >
    <div className={clipStyles}>{children}</div>
  </div>
);

const revealStyles = css({
  "&[data-shown]": { gridTemplateRows: "1fr", opacity: 1 },
  display: "grid",
  gridTemplateRows: "0fr",
  opacity: 0,
  // main-thread animation: opens once per pick, moving the rows below.
  transition:
    "grid-template-rows {durations.slow} {easings.outQuart}, opacity {durations.slow} {easings.outQuart}",
});

// `minBlockSize: 0` lets the `0fr` row close past its content.
const clipStyles = css({ minBlockSize: 0, overflow: "hidden" });
