import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { PauseIcon } from "@phosphor-icons/react/dist/ssr/Pause";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { StopIcon } from "@phosphor-icons/react/dist/ssr/Stop";
import type { ReactNode } from "react";

import { css } from "../styled-system/css";
import { flex, hstack } from "../styled-system/patterns";
import type { HoldableWindow } from "./holdable-windows";
import { AGENT_POINTER, popupDepthOf } from "./placement";
import type { Rect } from "./rect";
import { TITLE_BAR } from "./rect";
import type { ScreenBoxes } from "./screens/desk-place";
import { useLeftAnyway } from "./useLeftAnyway";
import { useLingering } from "./useLingering";
import { placedAt } from "./window-styles";

type Props = {
  /**
   * Answers seat `seatId` asking for window `appId`: hands it over, or not
   * now. See `Seats.answer`.
   */
  onAnswer: (seatId: string, appId: string, handOver: boolean) => void;
  /** Lets agents drive window `appId` again. See `Seats.giveBack`. */
  onGiveBack: (appId: string) => void;
  /** Ends seat `seatId`'s agent session, as the bar's Stop does. */
  onStop: (seatId: string) => void;
  /** Each monitor's box. */
  screens: ScreenBoxes;
  /** Every agent's seat. */
  seats: readonly Seat[];
  /** The windows on screen and at rest. */
  windows: readonly HoldableWindow[];
};

/**
 * What agents beside the user are doing, drawn over their windows, which
 * `WindowMarks` rings and tags:
 *
 * - an amber banner under the title bar on each window the user took from an
 *   agent, which gives it back or stops the agent,
 * - a violet one in its place on a window an agent asks the user for, which
 *   hands it over or says not now,
 * - and each agent's pointer, named, while over a window it uses; gray where
 *   it is paused. It stays on the monitor it points at.
 *
 * Each banner sits at its window's popups' depth, so it covers its window and
 * the windows stacked above stay above. The pointers go over everything, as
 * the user's own does.
 *
 * Banners slide down from under the title bar and back up.
 */
export const AgentSeats = ({
  onAnswer,
  onGiveBack,
  onStop,
  screens,
  seats,
  windows,
}: Props) => {
  const byApp = new Map(windows.map((window) => [window.appId, window]));
  const onScreen = (appId: string): boolean => byApp.has(appId);

  const banners = useLingering(
    seats.flatMap((seat) =>
      seat.taken
        .filter((appId) => onScreen(appId) && seat.asking?.window !== appId)
        .map((appId) => ({
          appId,
          key: `${seat.id}:${appId}`,
          name: seat.name,
          seat: seat.id,
        })),
    ),
    keyOf,
  );
  const asks = useLingering(
    seats.flatMap(({ asking, id, name, taken: paused }) =>
      asking === undefined || !onScreen(asking.window)
        ? []
        : [
            {
              appId: asking.window,
              back: paused.includes(asking.window),
              key: `${id}:asking:${asking.window}`,
              name,
              seat: id,
              why: asking.why,
            },
          ],
    ),
    keyOf,
  );

  return (
    <>
      {banners.shown.map(({ item, leaving }) => {
        const window = byApp.get(item.appId);
        return (
          window !== undefined && (
            <Banner
              detail={`${item.name} is paused here until you give it back.`}
              icon={
                <span className={pausedIconStyles}>
                  <PauseIcon aria-hidden weight="fill" />
                </span>
              }
              key={item.key}
              leaving={leaving}
              onLeft={() => {
                banners.left(item.key);
              }}
              title="You're using this window"
              tone="paused"
              window={window}
            >
              <Button
                label={`Give back to ${item.name}`}
                onClick={() => {
                  onGiveBack(item.appId);
                }}
                size="sm"
                variant="warning"
              >
                Give back
              </Button>
              <Button
                beforeIcon={<StopIcon aria-hidden weight="fill" />}
                onClick={() => {
                  onStop(item.seat);
                }}
                size="sm"
                variant="danger"
              >
                {`Stop ${item.name}`}
              </Button>
            </Banner>
          )
        );
      })}
      {asks.shown.map(({ item, leaving }) => {
        const window = byApp.get(item.appId);
        const answer = (handOver: boolean) => () => {
          onAnswer(item.seat, item.appId, handOver);
        };
        return (
          window !== undefined && (
            <Banner
              detail={`“${item.why}”`}
              icon={
                <RobotIcon
                  aria-hidden
                  className={bannerIconStyles}
                  weight="bold"
                />
              }
              key={item.key}
              leaving={leaving}
              onLeft={() => {
                asks.left(item.key);
              }}
              title={
                item.back
                  ? `${item.name} asks for this window back`
                  : `${item.name} wants to use this window`
              }
              tone="asking"
              window={window}
            >
              <Button
                label={
                  item.back
                    ? `Give back to ${item.name}`
                    : `Hand over to ${item.name}`
                }
                onClick={answer(true)}
                size="sm"
                variant="solid"
              >
                {item.back ? "Give back" : "Hand over"}
              </Button>
              <Button onClick={answer(false)} size="sm" variant="ghost">
                Not now
              </Button>
            </Banner>
          )
        );
      })}
      {seats.map(({ holds, id, name, pointer, taken: paused }) => {
        if (pointer === undefined) {
          return undefined;
        }
        const screen = Object.values(screens).find((box) =>
          contains(box, pointer),
        );
        if (screen === undefined) {
          return undefined;
        }
        const over = (appIds: readonly string[]) =>
          appIds.some((appId) => {
            const window = byApp.get(appId);
            return window !== undefined && contains(window.frame, pointer);
          });
        const dim = over(paused);
        return dim || over(holds) ? (
          <Pointer
            at={pointer}
            dim={dim}
            key={id}
            name={name}
            screen={screen}
          />
        ) : undefined;
      })}
    </>
  );
};

const keyOf = ({ key }: { key: string }): string => key;

/** A spot in the page's CSS pixels, which are the desk's. */
type Spot = { readonly x: number; readonly y: number };

/** Whether `spot` is in `rect`, which holds its left and top edges only. */
const contains = (rect: Rect, spot: Spot): boolean =>
  spot.x >= rect.x &&
  spot.x < rect.x + rect.width &&
  spot.y >= rect.y &&
  spot.y < rect.y + rect.height;

/**
 * Under the title bar of a window, sliding down from under it: a soft amber
 * band on a window the user took from an agent, which is the user's until
 * they give it back, or violet on one an agent asks for. `children` are its
 * buttons, at `size="sm"` so their text is no larger than the banner's.
 */
const Banner = ({
  children,
  detail,
  icon,
  leaving,
  onLeft,
  title,
  tone,
  window,
}: {
  children: ReactNode;
  detail: string;
  icon: ReactNode;
  leaving: boolean;
  onLeft: () => void;
  title: string;
  tone: "asking" | "paused";
  window: HoldableWindow;
}) => {
  useLeftAnyway(leaving, onLeft);
  const { frame } = window;
  return (
    // The window below its title bar, clipping the banner as it slides out
    // from under the bar.
    <div
      className={bannerClipStyles}
      style={placedAt(
        {
          ...frame,
          height: Math.max(0, frame.height - TITLE_BAR),
          y: frame.y + TITLE_BAR,
        },
        popupDepthOf(window.depth),
      )}
    >
      <div
        className={bannerStyles}
        data-asking={tone === "asking" ? "" : undefined}
        data-leaving={leaving ? "" : undefined}
        // Dark tokens on the violet, whatever the theme. The amber band is
        // soft, so it keeps the theme's.
        data-tone={tone === "asking" ? "overPhoto" : undefined}
        inert={leaving}
        onTransitionEnd={(event) => {
          if (
            leaving &&
            event.target === event.currentTarget &&
            event.propertyName === "translate"
          ) {
            onLeft();
          }
        }}
        role="status"
      >
        <span className={bannerWordsStyles}>
          {icon}
          <span className={bannerTextStyles}>
            <strong>{title}</strong>
            <span>{detail}</span>
          </span>
        </span>
        <span className={bannerButtonsStyles}>{children}</span>
      </div>
    </div>
  );
};

/**
 * An agent's pointer: a violet arrow with its name, which takes no pointer;
 * gray over a window the user took from it, where it waits.
 *
 * Clipped to `screen`, the monitor it is on, whose far edges its name flips
 * away from.
 */
const Pointer = ({
  at,
  dim,
  name,
  screen,
}: {
  at: Spot;
  dim: boolean;
  name: string;
  screen: Rect;
}) => {
  const x = at.x - screen.x;
  const y = at.y - screen.y;
  return (
    <div className={monitorStyles} style={placedAt(screen, AGENT_POINTER)}>
      <div
        className={pointerStyles}
        data-agent-pointer
        data-paused={dim ? "" : undefined}
        style={{
          insetBlockStart: `${String(y)}px`,
          insetInlineStart: `${String(x)}px`,
          ...roomPast(screen.width - x, screen.height - y),
        }}
      >
        <svg aria-hidden className={arrowStyles} viewBox="0 0 24 24">
          <path d="M4 2l14 10-6.5 1.2L15 21l-3 1.3-3.4-7.7L4 19z" />
        </svg>
        <span className={nameStyles}>{name}</span>
      </div>
    </div>
  );
};

/** Custom properties for `nameStyles`: the monitor's room past the pointer. */
const roomPast = (
  across: number,
  down: number,
): Record<`--${string}`, string> => ({
  "--room-across": `${String(across)}px`,
  "--room-down": `${String(down)}px`,
});

// The window under its title bar, passing the pointer through but for the
// banner.
const bannerClipStyles = css({
  borderEndEndRadius: "lg",
  borderEndStartRadius: "lg",
  overflow: "clip",
  pointerEvents: "none",
});

// Slides down from under the title bar on a spring, and back up quicker. Its
// buttons wrap under its words in a narrow window rather than squeeze them.
const bannerStyles = flex({
  _starting: { opacity: 0, translate: "0 -100%" },
  "&[data-asking]": { backgroundColor: "agent", color: "onAgent" },
  // Not now in white on the violet, as the banner's text is; the ghost's own
  // gray is too faint there.
  "&[data-asking] button:last-child": { color: "onAgent" },
  "&[data-leaving]": {
    opacity: 0,
    transition:
      "opacity {durations.fast} {easings.in}, translate {durations.springs.snappy} {easings.springs.snappy}",
    translate: "0 -100%",
  },
  align: "center",
  backgroundColor:
    "color-mix(in oklab, {colors.agentPaused} 14%, {colors.background})",
  borderBlockEnd:
    "1px solid color-mix(in oklab, {colors.agentPaused} 45%, transparent)",
  boxShadow: "lifted",
  color: "foreground",
  columnGap: 4,
  fontSize: "sm",
  opacity: 1,
  paddingBlock: 3.5,
  paddingInline: 4,
  pointerEvents: "auto",
  rowGap: 3,
  transition:
    "opacity {durations.normal} {easings.out}, translate {durations.springs.smooth} {easings.springs.smooth}",
  translate: "0 0",
  wrap: "wrap",
});

// Its icon beside its words, however narrow the window. The basis is the width
// the words keep before the buttons wrap under them.
const bannerWordsStyles = hstack({
  flexBasis: "{spacing.68}",
  flexGrow: 1,
  gap: 4,
  minInlineSize: 0,
});

// Its buttons, past its words. The last shrinks: one that names an agent with a
// long name is cut short, so it neither squeezes the words nor leaves the window.
const bannerButtonsStyles = hstack({
  "& > :last-child": { maxInlineSize: 56, minInlineSize: 0 },
  "& > :not(:last-child)": { flexShrink: 0 },
  gap: 2,
  marginInlineStart: "auto",
  minInlineSize: 0,
  whiteSpace: "nowrap",
});

// The paused banner's pause, white on an amber tile.
const pausedIconStyles = css({
  "& svg": { blockSize: 4, inlineSize: 4 },
  alignItems: "center",
  backgroundColor: "agentPaused",
  blockSize: 8,
  borderRadius: "md",
  color: "onAgent",
  display: "flex",
  flexShrink: 0,
  inlineSize: 8,
  justifyContent: "center",
});

const bannerIconStyles = css({ blockSize: 5, flexShrink: 0, inlineSize: 5 });

const bannerTextStyles = flex({
  "&:not([data-asking] *) > span": { color: "muted" },
  direction: "column",
  lineHeight: "tight",
  minInlineSize: 0,
});

const monitorStyles = css({ overflow: "clip", pointerEvents: "none" });

// As wide as its arrow and name, however near the monitor's edge.
const pointerStyles = hstack({
  alignItems: "flex-start",
  gap: 0.5,
  inlineSize: "max-content",
  position: "absolute",
});

const arrowStyles = css({
  "[data-paused] > &": { fill: "agentPointerPaused" },
  blockSize: 4.5,
  fill: "agent",
  flexShrink: 0,
  inlineSize: 4.5,
  stroke: "onAgent",
  strokeLinejoin: "round",
  strokeWidth: "1.4",
});

// Below and after the arrow, or flipped to the arrow's other side on each axis
// without room for it. `100%` in `translate` is the name's own size, so the
// second part of each `clamp` is its room to spare, in the thousands: past the
// first part with too little, and past the last with enough. A long name is cut
// short, so a narrow monitor has room on one side.
const nameStyles = css({
  "[data-paused] > &": { backgroundColor: "agentPointerPaused" },
  backgroundColor: "agent",
  borderRadius: "full",
  color: "onAgent",
  fontSize: "xs",
  fontWeight: "semibold",
  marginBlockStart: 3.5,
  marginInlineStart: -1,
  maxInlineSize: 56,
  overflow: "hidden",
  paddingInline: 1.5,
  textOverflow: "ellipsis",
  translate:
    "clamp(-100% - {spacing.4}, (var(--room-across) - {spacing.4} - 100%) * 9999, 0px) clamp(-100% - {spacing.3.5}, (var(--room-down) - {spacing.3.5} - 100%) * 9999, 0px)",
  whiteSpace: "nowrap",
});
