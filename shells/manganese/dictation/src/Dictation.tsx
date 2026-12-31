import { logger } from "@domicile-desktop/sdk/logger";
import { hideFromCaptures } from "@domicile-desktop/sdk/portal";
import { useScreenRegion } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import type { ReactNode } from "react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { css } from "../styled-system/css";
import type { Dictation as Dictating } from "./create-dictation";
import { DictationCard } from "./DictationCard";
import { DictationPill } from "./DictationPill";
import type { DictationState } from "./state";
import { DictationStateKind } from "./state";
import { titleOf } from "./title-of";

const log = logger("dictation");

type Props = {
  dictation: Dictating;
  /** The screen to show on: the one with the keyboard. */
  screen: string;
};

/**
 * What dictation is doing, at the bottom of `screen`: a pill while the
 * microphone is on and while its words are written, and a card for what needs
 * an answer. Nothing while there is nothing to say. A screen reader is told
 * its few words too.
 *
 * It takes no keyboard, so the window being dictated into keeps it, and it is
 * left out of recordings and casts.
 */
export const Dictation = ({ dictation, screen }: Props) => {
  const state = useSyncExternalStore(dictation.subscribe, dictation.state);
  const shown = drawn(state, dictation);
  return (
    <>
      {/* Always here, as a status is read out when its words change. */}
      <p aria-label="Dictation" className={saidStyles} role="status">
        {state.kind !== DictationStateKind.Idle && titleOf(state)}
      </p>
      {shown !== undefined && <Floating screen={screen}>{shown}</Floating>}
    </>
  );
};

const drawn = (
  state: DictationState,
  dictation: Dictating,
): ReactNode | undefined => {
  switch (state.kind) {
    case DictationStateKind.Idle: {
      return undefined;
    }
    case DictationStateKind.Listening:
    case DictationStateKind.Writing: {
      return <DictationPill onCancel={dictation.cancel} state={state} />;
    }
    case DictationStateKind.Kept:
    case DictationStateKind.Failed:
    case DictationStateKind.Offered:
    case DictationStateKind.OfferedTidying:
    case DictationStateKind.Downloading:
    case DictationStateKind.DownloadFailed:
    case DictationStateKind.Ready: {
      return (
        <DictationCard
          onDismiss={dictation.dismiss}
          onDownload={dictation.download}
          onStopDownload={dictation.stopDownload}
          state={state}
        />
      );
    }
  }
};

const Floating = ({
  children,
  screen,
}: {
  children: ReactNode;
  screen: string;
}) => {
  const region = useScreenRegion(screen);
  const floating = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const drawn = floating.current;
    if (drawn === null) {
      throw new Error("dictation is not drawn");
    }
    hideFromCaptures(drawn).catch((error: unknown) => {
      log.error("not hidden from captures", error);
    });
    drawn.addEventListener("mousedown", keepKeyboard);
    return () => {
      drawn.removeEventListener("mousedown", keepKeyboard);
    };
  }, []);

  return (
    <div className={regionStyles} style={region}>
      <div className={floatingStyles} ref={floating}>
        {children}
      </div>
    </div>
  );
};

/** A press would take the keyboard from the window being dictated into. */
const keepKeyboard = (event: MouseEvent): void => {
  event.preventDefault();
};

const saidStyles = css({ srOnly: true });

// Spans the screen so its content can sit at its foot; takes no clicks itself.
const regionStyles = css({
  alignItems: "flex-end",
  display: "flex",
  inset: 0,
  justifyContent: "center",
  paddingBlockEnd: 10,
  pointerEvents: "none",
  position: "fixed",
  zIndex: "toast",
});

// Its own stacking context and group, or Element Capture will not leave it
// out. Springs in from the edge of the screen it sits at.
const floatingStyles = css({
  _starting: {
    transform: "translateY(calc(100% + {spacing.10}))",
  },
  borderRadius: "xl",
  isolation: "isolate",
  pointerEvents: "auto",
  transition: "transform {durations.springs.smooth} {easings.springs.smooth}",
});
