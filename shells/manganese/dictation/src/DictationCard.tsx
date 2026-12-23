import { logger } from "@domicile-desktop/sdk/logger";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { CSSProperties, ReactNode } from "react";
import { useId, useState } from "react";
import { css } from "../styled-system/css";
import { hstack, stack } from "../styled-system/patterns";
import type { DictationState } from "./state";
import { DictationStateKind, KeptBecause } from "./state";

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
          title="Set up dictation"
        >
          <p className={wordsStyles}>
            Dictation runs on this computer. What you say is never sent
            anywhere. It needs a one-time download of {megabytes(state.bytes)}.
          </p>
        </Titled>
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
          title="Setting up dictation"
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
          title="The download stopped"
        >
          <p className={wordsStyles}>
            Check your connection. It goes on from where it stopped.
          </p>
        </Titled>
      );
    }
    case DictationStateKind.Ready: {
      return (
        <Titled buttons={<Done onDismiss={onDismiss} />} title="Ready">
          <p className={wordsStyles}>Hold the same keys and talk.</p>
        </Titled>
      );
    }
    case DictationStateKind.Failed: {
      return (
        <Titled
          buttons={<Done onDismiss={onDismiss} />}
          title="Dictation couldn’t listen"
        >
          <p className={wordsStyles}>
            Check that a microphone is connected, then try again.
          </p>
        </Titled>
      );
    }
    case DictationStateKind.Kept: {
      return (
        <Kept because={state.because} onDismiss={onDismiss} text={state.text} />
      );
    }
  }
};

const Done = ({ onDismiss }: { onDismiss: () => void }) => (
  <Button onClick={onDismiss} rounded>
    Done
  </Button>
);

/** What was said but typed nowhere, to copy. */
const Kept = ({
  because,
  onDismiss,
  text,
}: {
  because: KeptBecause;
  onDismiss: () => void;
  text: string;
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
                .writeText(text)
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
      title={refused ? "Couldn’t copy" : notTyped(because)}
    >
      <p className={saidStyles}>{text}</p>
    </Titled>
  );
};

const notTyped = (because: KeptBecause): string => {
  switch (because) {
    case KeptBecause.WindowChanged: {
      return "Not typed: you switched windows";
    }
    case KeptBecause.NoWindow: {
      return "Not typed: no window is open to type in";
    }
    case KeptBecause.NotTyped: {
      return "Not typed: the window didn’t take it";
    }
  }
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
