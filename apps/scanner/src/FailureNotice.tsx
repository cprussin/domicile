import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { Failure } from "./trouble";

type Props = { failure: Failure; onDismiss: () => void };

/** What went wrong with the scanner and what to do, over the glass. */
export const FailureNotice = ({ failure, onDismiss }: Props) => (
  <div className={noticeStyles} role="alert" title={failure.detail}>
    <span className={iconStyles}>
      <WarningCircleIcon aria-hidden size={20} weight="bold" />
    </span>
    <div className={textStyles}>
      <span className={titleStyles}>{failure.title}</span>
      <span className={hintStyles}>{failure.hint}</span>
    </div>
    <Button onClick={onDismiss} size="sm" variant="ghost">
      Dismiss
    </Button>
  </div>
);

const noticeStyles = flex({
  align: "center",
  backgroundColor: "color-mix(in oklab, {colors.warning} 14%, transparent)",
  borderRadius: "xl",
  flexShrink: 0,
  gap: 3,
  paddingBlock: 2.5,
  paddingInline: 4,
});

const iconStyles = css({ color: "warning", display: "flex" });

const textStyles = flex({ direction: "column", flexGrow: 1, gap: 0.5 });

const titleStyles = css({ fontSize: "sm", fontWeight: "medium" });

const hintStyles = css({ color: "muted", fontSize: "ui" });
