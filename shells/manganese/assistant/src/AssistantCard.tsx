import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import type { ReactNode } from "react";
import { css } from "../styled-system/css";
import { center, hstack, stack } from "../styled-system/patterns";
import type { Notice } from "./state";
import { NoticeKind } from "./state";

type Props = {
  /** What the header's end holds, such as Stop. */
  action?: ReactNode | undefined;
  children: ReactNode;
  /** Something that did not work. */
  notice?: Notice | undefined;
  onDownloadSpeech?: (() => void) | undefined;
  /** What it is doing; without one there is no header. */
  title?: string | undefined;
};

/** A card of the assistant's: its violet mark, a title and what is under it. */
export const AssistantCard = ({
  action,
  children,
  notice,
  onDownloadSpeech,
  title,
}: Props) => (
  <section aria-label="Assistant" className={cardStyles}>
    {title !== undefined && (
      <header className={headerStyles}>
        <span aria-hidden className={markStyles}>
          <RobotIcon size={18} />
        </span>
        <h2 className={titleStyles}>{title}</h2>
        {action}
      </header>
    )}
    {notice !== undefined && (
      <div className={noticeStyles} role="alert">
        <span>{noticeWords(notice)}</span>
        {notice.kind === NoticeKind.SpeechNotDownloaded && (
          <Button onClick={onDownloadSpeech} size="sm" variant="outline">
            Download
          </Button>
        )}
      </div>
    )}
    {children}
  </section>
);

const noticeWords = (notice: Notice): string => {
  switch (notice.kind) {
    case NoticeKind.NotSent: {
      return "That wasn’t sent. Try again.";
    }
    case NoticeKind.NotHeard: {
      return "Couldn’t listen. Check that a microphone is connected.";
    }
    case NoticeKind.NotSignedIn: {
      return "Couldn’t open the sign-in page. Try again.";
    }
    case NoticeKind.SpeechNotDownloaded: {
      return `To talk, download speech recognition once: ${String(Math.round(notice.bytes / 1_000_000))} MB. Your voice stays on this computer.`;
    }
  }
};

const cardStyles = stack({
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "xl",
  boxShadow: "{shadows.lifted}",
  color: "foreground",
  gap: 3.5,
  inlineSize: 150,
  maxInlineSize: "calc(100vw - {spacing.8})",
  padding: 4.5,
});

const headerStyles = hstack({ gap: 2.5 });

const markStyles = center({
  backgroundColor: "agent",
  blockSize: 7.5,
  borderRadius: "lg",
  color: "onAgent",
  flexShrink: 0,
  inlineSize: 7.5,
});

const titleStyles = css({
  flexGrow: 1,
  fontWeight: "semibold",
  margin: 0,
  minInlineSize: 0,
  overflowWrap: "anywhere",
});

const noticeStyles = hstack({
  backgroundColor: "fillSubtle",
  borderRadius: "lg",
  gap: 3,
  justifyContent: "space-between",
  paddingBlock: 2,
  paddingInline: 3,
});
