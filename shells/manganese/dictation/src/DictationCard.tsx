import { logger } from "@domicile-desktop/sdk/logger";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { CSSProperties, ReactNode } from "react";
import { useId, useState } from "react";
import { css } from "../styled-system/css";
import { hstack, stack } from "../styled-system/patterns";
import type { DictationState } from "./state";
import { DictationStateKind } from "./state";
import { titleOf } from "./title-of";

const log = logger("dictation");

type Props = {
  state: Exclude<
    DictationState,
    {
      kind:
        | DictationStateKind.Idle
        | DictationStateKind.Listening
        | DictationStateKind.Writing;
    }
  >;
  onDismiss: () => void;
  onDownload: () => void;
  onStopDownload: () => void;
};

/** What dictation needs an answer to, or has to say after it. */
export const DictationCard = ({
  onDismiss,
  onDownload,
  onStopDownload,
  state,
}: Props) => {
  switch (state.kind) {
    case DictationStateKind.Offered: {
      return (
        <Offer
          onDismiss={onDismiss}
          onDownload={onDownload}
          title={titleOf(state)}
        >
          Dictation runs on this computer. What you say is never sent anywhere.
          It needs a one-time download of {megabytes(state.bytes)}.
        </Offer>
      );
    }
    case DictationStateKind.OfferedTidying: {
      return (
        <Offer
          onDismiss={onDismiss}
          onDownload={onDownload}
          title={titleOf(state)}
        >
          Dictation can take out your false starts and fix the punctuation as
          you talk, on this computer. It needs a one-time download of{" "}
          {megabytes(state.bytes)}.
        </Offer>
      );
    }
    case DictationStateKind.Downloading: {
      return (
        <Titled
          buttons={
            <>
              <Button onClick={onStopDownload} rounded>
                Stop
              </Button>
              <Button onClick={onDismiss} rounded>
                Hide
              </Button>
            </>
          }
          title={titleOf(state)}
        >
          <Bar fraction={state.held / state.bytes} />
          <p className={wordsStyles}>
            {megabytes(state.held)} of {megabytes(state.bytes)}
          </p>
        </Titled>
      );
    }
    case DictationStateKind.DownloadFailed: {
      return (
        <Titled
          buttons={
            <>
              <Button onClick={onDismiss} rounded>
                Not now
              </Button>
              <Button onClick={onDownload} rounded variant="solid">
                Try again
              </Button>
            </>
          }
          title={titleOf(state)}
        >
          <p className={wordsStyles}>
            Check your connection. It goes on from where it stopped.
          </p>
        </Titled>
      );
    }
    case DictationStateKind.Ready: {
      return (
        <Titled buttons={<Done onDismiss={onDismiss} />} title={titleOf(state)}>
          <p className={wordsStyles}>Hold the same keys and talk.</p>
        </Titled>
      );
    }
    case DictationStateKind.Failed: {
      return (
        <Titled buttons={<Done onDismiss={onDismiss} />} title={titleOf(state)}>
          <p className={wordsStyles}>
            Check that a microphone is connected, then try again.
          </p>
        </Titled>
      );
    }
    case DictationStateKind.Kept: {
      return <Kept onDismiss={onDismiss} state={state} />;
    }
  }
};

const Offer = ({
  children,
  onDismiss,
  onDownload,
  title,
}: Pick<Props, "onDismiss" | "onDownload"> & {
  children: ReactNode;
  title: string;
}) => (
  <Titled
    buttons={
      <>
        <Button onClick={onDismiss} rounded>
          Not now
        </Button>
        <Button onClick={onDownload} rounded variant="solid">
          Download
        </Button>
      </>
    }
    title={title}
  >
    <p className={wordsStyles}>{children}</p>
  </Titled>
);

const Done = ({ onDismiss }: { onDismiss: () => void }) => (
  <Button onClick={onDismiss} rounded>
    Done
  </Button>
);

/** What was said but typed nowhere, to copy. */
const Kept = ({
  onDismiss,
  state,
}: {
  onDismiss: () => void;
  state: Extract<DictationState, { kind: DictationStateKind.Kept }>;
}) => {
  const [refused, setRefused] = useState(false);
  return (
    <Titled
      buttons={
        <>
          <Button onClick={onDismiss} rounded>
            Dismiss
          </Button>
          <Button
            onClick={() => {
              navigator.clipboard
                .writeText(state.text)
                .then(onDismiss, (error: unknown) => {
                  setRefused(true);
                  log.error("the words were not copied", error);
                });
            }}
            rounded
            variant="solid"
          >
            Copy
          </Button>
        </>
      }
      title={refused ? "Couldn’t copy" : titleOf(state)}
    >
      <p className={saidStyles}>{state.text}</p>
    </Titled>
  );
};

const Titled = ({
  buttons,
  children,
  title,
}: {
  buttons: ReactNode;
  children: ReactNode;
  title: string;
}) => {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className={cardStyles}>
      <h2 className={titleStyles} id={heading}>
        {title}
      </h2>
      {children}
      <div className={buttonsStyles}>{buttons}</div>
    </section>
  );
};

/** How far the download has come. */
const Bar = ({ fraction }: { fraction: number }) => (
  <div
    aria-label="Download"
    aria-valuenow={Math.floor(fraction * 100)}
    className={barStyles}
    role="progressbar"
    // Inline because the fraction is a runtime value Panda cannot extract.
    style={{ "--dictation-download": fraction } as CSSProperties}
  />
);

const megabytes = (bytes: number): string =>
  `${String(Math.round(bytes / 1_000_000))} MB`;

const cardStyles = stack({
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "xl",
  boxShadow: "{shadows.lifted}",
  color: "foreground",
  gap: 3,
  inlineSize: 112,
  maxInlineSize: "calc(100vw - {spacing.8})",
  paddingBlock: 4,
  paddingInline: 5,
});

const titleStyles = css({
  fontSize: "lg",
  fontWeight: "semibold",
  margin: 0,
});

const wordsStyles = css({
  color: "textSoft",
  fontVariantNumeric: "tabular-nums",
  margin: 0,
});

const saidStyles = css({
  backgroundColor: "background",
  borderRadius: "lg",
  margin: 0,
  maxBlockSize: 48,
  overflowY: "auto",
  padding: 3,
});

const buttonsStyles = hstack({ gap: 2, justifyContent: "flex-end" });

const barStyles = css({
  _before: {
    backgroundColor: "accent",
    content: '""',
    inset: 0,
    position: "absolute",
    transform: "scaleX(var(--dictation-download))",
    transformOrigin: "left",
    transition: "transform {durations.normal} {easings.out}",
  },
  backgroundColor: "border",
  blockSize: 1,
  borderRadius: "full",
  overflow: "hidden",
  position: "relative",
});
