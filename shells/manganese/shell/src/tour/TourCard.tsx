import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { useScreenRegion } from "@domicile-desktop/sdk-component-library/DisplayProvider";
import { Kbd } from "@domicile-desktop/sdk-component-library/Kbd";
import type { MouseEvent, ReactNode } from "react";

import { css } from "../../styled-system/css";
import { flex, hstack } from "../../styled-system/patterns";
import type { Lesson } from "./tour";

type Props = {
  /** Which lesson to show, past the last once every one is done. */
  at: number;
  /** The launcher's keys, or `undefined` on a shell that binds none. */
  launcher: readonly string[] | undefined;
  lessons: readonly Lesson[];
  onEnd: () => void;
  onNext: () => void;
  /** The screen to show on: the one with the keyboard. */
  screen: string;
};

/**
 * One lesson of the tour, at the bottom of `screen` over the windows it is
 * about. It takes no keyboard, so the keys it teaches do what they do.
 */
export const TourCard = ({
  at,
  launcher,
  lessons,
  onEnd,
  onNext,
  screen,
}: Props) => {
  const region = useScreenRegion(screen);
  const lesson = lessons[at];
  return (
    <div className={screenStyles} style={region}>
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: a press leaves the keyboard where it is */}
      <section
        aria-label="Tour"
        className={cardStyles}
        onMouseDown={keepKeyboard}
      >
        {lesson === undefined ? (
          <Words
            body={`${launcher === undefined ? "" : `${launcher.join(" + ")} opens anything. `}Settings has the rest, and this tour too.`}
            title="It's all yours"
          >
            <Button onClick={onEnd} variant="accent">
              Done
            </Button>
          </Words>
        ) : (
          <>
            <Words body={lesson.body} title={lesson.title}>
              <span className={keysStyles}>
                {lesson.keys.map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
              </span>
            </Words>
            <div className={footerStyles}>
              <span
                aria-label={`Step ${at + 1} of ${lessons.length}`}
                className={dotsStyles}
                role="img"
              >
                {lessons.map(({ title }, step) => (
                  <span
                    className={dotStyles}
                    data-done={step <= at ? "" : undefined}
                    key={title}
                  />
                ))}
              </span>
              <Button onClick={onNext} variant="ghost">
                Skip this
              </Button>
              <Button onClick={onEnd} variant="ghost">
                End the tour
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

/** What the card says, read out as it changes, beside `children`. */
const Words = ({
  body,
  children,
  title,
}: {
  body: string;
  children: ReactNode;
  title: string;
}) => (
  <div className={wordsStyles}>
    <div aria-live="polite" className={textStyles}>
      <h2 className={titleStyles}>{title}</h2>
      <p className={bodyStyles}>{body}</p>
    </div>
    {children}
  </div>
);

/** A press would take the keyboard from the window the card is over. */
const keepKeyboard = (event: MouseEvent): void => {
  event.preventDefault();
};

// Spans the screen so the card can sit at its foot; takes no clicks itself.
// Over the overview and the launcher, which it is about too.
const screenStyles = css({
  alignItems: "flex-end",
  display: "flex",
  justifyContent: "center",
  paddingBlockEnd: 6,
  paddingInline: 4,
  pointerEvents: "none",
  position: "fixed",
  zIndex: "modal",
});

const cardStyles = css({
  backgroundColor: "card",
  border: "1px solid {colors.borderStrong}",
  borderRadius: "xl",
  boxShadow: "xl",
  color: "foreground",
  inlineSize: "min(100%, {spacing.180})",
  paddingBlock: 5,
  paddingInline: 6,
  pointerEvents: "auto",
});

const wordsStyles = hstack({ gap: 6 });

const textStyles = css({ flexGrow: 1, minInlineSize: 0 });

const titleStyles = css({
  fontSize: "xl",
  fontWeight: "bold",
  lineHeight: "tight",
  margin: 0,
});

const bodyStyles = css({
  color: "muted",
  lineHeight: "normal",
  margin: 0,
  marginBlockStart: 1.5,
});

// `Kbd` is sized by its text.
const keysStyles = hstack({
  flexShrink: 0,
  fontSize: "2xl",
  gap: 2,
  whiteSpace: "nowrap",
});

const footerStyles = hstack({ gap: 1, marginBlockStart: 3 });

const dotsStyles = flex({ flexGrow: 1, gap: 1.5 });

const dotStyles = css({
  "&[data-done]": { backgroundColor: "accent" },
  backgroundColor: "border",
  blockSize: 2,
  borderRadius: "full",
  inlineSize: 2,
});
