import type { ReactNode } from "react";
import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";

type Props = {
  /** What the user can do about it. */
  action?: ReactNode | undefined;
  children: ReactNode;
};

/** Something the assistant's card says beside what it shows. */
export const AssistantNotice = ({ action, children }: Props) => (
  <div className={noticeStyles}>
    <span className={wordsStyles}>{children}</span>
    {action}
  </div>
);

const noticeStyles = hstack({
  backgroundColor: "fillSubtle",
  borderRadius: "lg",
  gap: 3,
  justifyContent: "space-between",
  paddingBlock: 2,
  paddingInline: 3,
});

const wordsStyles = css({ fontVariantNumeric: "tabular-nums" });
