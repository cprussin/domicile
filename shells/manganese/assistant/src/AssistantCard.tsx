import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import type { ReactNode } from "react";
import { css } from "../styled-system/css";
import { center, hstack, stack } from "../styled-system/patterns";
import { AssistantNotice } from "./AssistantNotice";
import type { Notice } from "./state";
import { NoticeKind } from "./state";

type Props = {
  /** What the header's end holds, such as Stop. */
  action?: ReactNode | undefined;
  children: ReactNode;
  /** Something that did not work. */
  notice?: Notice | undefined;
  onDownloadSpeech?: (() => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
  /** What it is doing; without one there is no header. */
  title?: string | undefined;
};

/** A card of the assistant's: its violet mark, a title and what is under it. */
export const AssistantCard = ({
  action,
  children,
  notice,
  onDownloadSpeech,
  onOpenSettings,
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
      <div role="alert">
        <AssistantNotice
          action={
            <NoticeAction
              notice={notice}
              onDownloadSpeech={onDownloadSpeech}
              onOpenSettings={onOpenSettings}
            />
          }
        >
          {noticeWords(notice)}
        </AssistantNotice>
      </div>
    )}
    {children}
  </section>
);

const NoticeAction = ({
  notice,
  onDownloadSpeech,
  onOpenSettings,
}: Pick<Props, "onDownloadSpeech" | "onOpenSettings"> & {
  notice: Notice;
}): ReactNode => {
  switch (notice.kind) {
    case NoticeKind.NotSent:
    case NoticeKind.NotHeard:
    case NoticeKind.NotSignedIn: {
      return undefined;
    }
    case NoticeKind.NoKeyToCall: {
      return (
        <Button onClick={onOpenSettings} size="sm" variant="outline">
          Open Settings
        </Button>
      );
    }
    case NoticeKind.SpeechNotDownloaded: {
      return (
        <Button onClick={onDownloadSpeech} size="sm" variant="outline">
          Download
        </Button>
      );
    }
  }
};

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
    case NoticeKind.NoKeyToCall: {
      return "Live voice needs an OpenAI API key.";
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
