import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { MicrophoneIcon } from "@phosphor-icons/react/dist/ssr/Microphone";
import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { css } from "../styled-system/css";
import { hstack, stack } from "../styled-system/patterns";
import type { DictationState } from "./state";
import { DictationStateKind, LEVELS_KEPT } from "./state";
import { titleOf } from "./title-of";

type Props = {
  state: Extract<
    DictationState,
    { kind: DictationStateKind.Listening | DictationStateKind.Writing }
  >;
  onCancel: () => void;
};

/**
 * Says whether the microphone is on: red, with how loud it is and for how
 * long, while it is, and gray once it is off and its words are being written.
 * Words the window can't show are above that.
 */
export const DictationPill = ({ onCancel, state }: Props) => {
  const listening = state.kind === DictationStateKind.Listening;
  return (
    <section
      aria-label="Dictation"
      className={pillStyles}
      data-words={state.words === "" ? undefined : ""}
    >
      {state.words !== "" && (
        <div className={wordsStyles}>
          <p className={paragraphStyles}>{state.words}</p>
        </div>
      )}
      <div className={rowStyles}>
        <span
          aria-hidden
          className={microphoneStyles}
          data-on={listening ? "" : undefined}
        >
          <MicrophoneIcon size={20} weight="fill" />
        </span>
        <span className={stateStyles}>{titleOf(state)}</span>
        {listening ? (
          <>
            <Levels levels={state.levels} />
            <Elapsed sinceMs={state.sinceMs} />
          </>
        ) : (
          <span className={softStyles}>Microphone off</span>
        )}
        <Button onClick={onCancel} rounded size="lg">
          Cancel
        </Button>
      </div>
    </section>
  );
};

/** The newest levels as bars, the last one at the end. */
const Levels = ({ levels }: { levels: readonly number[] }) => {
  const quiet = Array.from({ length: LEVELS_KEPT - levels.length }, () => 0);
  return (
    <span aria-hidden className={levelsStyles}>
      {[...quiet, ...levels].map((level, at) => (
        <span
          className={levelStyles}
          key={at}
          // Inline because the level is a runtime value Panda cannot extract.
          style={{ "--dictation-level": level } as CSSProperties}
        />
      ))}
    </span>
  );
};

/** How long the microphone has been on, as minutes and seconds. */
const Elapsed = ({ sinceMs }: { sinceMs: number }) => {
  const [now, setNow] = useState(sinceMs);
  useEffect(() => {
    const ticking = setInterval(() => {
      setNow(Date.now());
    }, TICK_MS);
    return () => {
      clearInterval(ticking);
    };
  }, []);
  const seconds = Math.max(0, Math.floor((now - sinceMs) / 1000));
  return (
    <span aria-label="Listened" className={softStyles} role="timer">
      {`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
    </span>
  );
};

/** Often enough that the seconds never lag by more than this. */
const TICK_MS = 250;

const pillStyles = stack({
  "&[data-words]": { borderRadius: "3xl", inlineSize: 120 },
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "full",
  boxShadow: "{shadows.lifted}",
  color: "foreground",
  fontSize: "lg",
  gap: 2,
  maxInlineSize: "calc(100vw - {spacing.8})",
  paddingBlock: 2,
  paddingInline: 2,
});

// Two lines high however much was said, so the pill's height stays put.
// Reversed so it stays scrolled to its end, where the newest words are.
const wordsStyles = css({
  _starting: { blockSize: 0, opacity: 0 },
  blockSize: 14,
  display: "flex",
  flexDirection: "column-reverse",
  lineHeight: "{spacing.7}",
  marginBlockStart: 2,
  marginInline: 3,
  overflowWrap: "anywhere",
  overflowY: "auto",
  scrollbarWidth: "none",
  // main-thread animation: runs once, as the first words show.
  transition:
    "block-size {durations.springs.smooth} {easings.springs.smooth}, opacity {durations.fast} {easings.out}",
});

const paragraphStyles = css({ margin: 0 });

// The button keeps to the end where words make the pill wide.
const rowStyles = hstack({
  "& > button": { marginInlineStart: "auto" },
  gap: 3.5,
  whiteSpace: "nowrap",
});

const microphoneStyles = css({
  "&[data-on]": { backgroundColor: "dangerFill", color: "onDanger" },
  alignItems: "center",
  backgroundColor: "border",
  blockSize: 10,
  borderRadius: "full",
  color: "textSoft",
  display: "flex",
  flexShrink: 0,
  inlineSize: 10,
  justifyContent: "center",
  transition:
    "background-color {durations.fast} {easings.out}, color {durations.fast} {easings.out}",
});

const stateStyles = css({ fontWeight: "semibold" });

const softStyles = css({
  color: "textSoft",
  fontVariantNumeric: "tabular-nums",
});

const levelsStyles = hstack({ blockSize: 7, gap: 1 });

// Each bar is full height and scaled, so a level changes without layout. A
// quiet one is a dot.
const levelStyles = css({
  backgroundColor: "accent",
  blockSize: "full",
  borderRadius: "full",
  inlineSize: 1,
  transform: "scaleY(calc(0.15 + 0.85 * var(--dictation-level)))",
});
