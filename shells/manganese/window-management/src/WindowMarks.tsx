import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { PauseIcon } from "@phosphor-icons/react/dist/ssr/Pause";
import { RobotIcon } from "@phosphor-icons/react/dist/ssr/Robot";
import { ScreencastIcon } from "@phosphor-icons/react/dist/ssr/Screencast";
import { StopIcon } from "@phosphor-icons/react/dist/ssr/Stop";
import type { ReactNode, TransitionEvent } from "react";

import { css, cx } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";
import type { HoldableWindow } from "./holdable-windows";
import { popupDepthOf } from "./placement";
import { useLeftAnyway } from "./useLeftAnyway";
import { useLingering } from "./useLingering";
import { placedAt } from "./window-styles";

type Props = {
  /** Whether window `id` fills its screen, so its marks go inside it. */
  fillsScreen: (id: string) => boolean;
  /**
   * The window the user can share in place of the one shared now, or
   * `undefined` for none.
   */
  offered: string | undefined;
  /** Shares window `id` in place of the one shared now. */
  onShare: (id: string) => void;
  /** Ends seat `seatId`'s agent session, as the bar's Stop does. */
  onStop: (seatId: string) => void;
  /** Ends every share of window `id`. */
  onStopSharing: (id: string) => void;
  /** Takes a window from the agent using it. See `Seats.takeOver`. */
  onTakeOver: (window: HoldableWindow) => void;
  /** Every agent's seat. */
  seats: readonly Seat[];
  /** The window ids of the windows shared, as on a call. */
  shared: ReadonlySet<string>;
  /** The windows on screen and at rest. */
  windows: readonly HoldableWindow[];
};

/**
 * A ring around each window someone besides the user sees or drives, with
 * tags on its top edge saying who:
 *
 * - red, "Shared", on a window shared on a call; its button ends the share,
 * - violet, the agent's name, on a window an agent uses; its buttons take the
 *   window over and stop the agent,
 * - amber, "Paused", on one the user took from its agent, and "Asking" on one
 *   an agent asks for. `AgentSeats`'s banners have those two's buttons.
 *
 * While a window is shared, the one the user is in has a white "Share this
 * window" button there instead, with no ring.
 *
 * A window both shared and used has both rings, red inside violet, and both
 * tags.
 *
 * The marks are the shell's, over the window and its popups, so a share
 * of the window doesn't show them, and windows stacked above stay above. They
 * fade in and out, and turn amber in place.
 */
export const WindowMarks = ({
  fillsScreen,
  offered,
  onShare,
  onStop,
  onStopSharing,
  onTakeOver,
  seats,
  shared,
  windows,
}: Props) => {
  const offers = useLingering(
    windows.flatMap(({ id }) =>
      id === offered && !shared.has(id) ? [id] : [],
    ),
    itself,
  );
  const shares = useLingering(
    windows.flatMap(({ id }) => (shared.has(id) ? [id] : [])),
    itself,
  );
  const uses = useLingering(
    seats.flatMap((seat) =>
      windows.flatMap(({ appId }) => usageOf(seat, appId) ?? []),
    ),
    keyOf,
  );
  return windows.map((window) => {
    const share = shares.shown.find(({ item }) => item === window.id);
    const used = uses.shown.filter(({ item }) => item.appId === window.appId);
    const offer = offers.shown.find(({ item }) => item === window.id);
    return (
      (share !== undefined || offer !== undefined || used.length > 0) && (
        <div
          className={marksStyles}
          data-inside={fillsScreen(window.id) ? "" : undefined}
          key={window.id}
          style={placedAt(window.frame, popupDepthOf(window.depth))}
        >
          {used.map(({ item, leaving }) => (
            <AgentRing
              key={item.key}
              leaving={leaving}
              onLeft={() => {
                uses.left(item.key);
              }}
              outer={share !== undefined}
              use={item}
            />
          ))}
          {share !== undefined && (
            <SharedRing
              leaving={share.leaving}
              onLeft={() => {
                shares.left(window.id);
              }}
              window={window.id}
            />
          )}
          <div className={tagsStyles}>
            {offer !== undefined && (
              <ShareOffer
                leaving={offer.leaving}
                onLeft={() => {
                  offers.left(window.id);
                }}
                onShare={() => {
                  onShare(window.id);
                }}
              />
            )}
            {share !== undefined && (
              <SharedTag
                leaving={share.leaving}
                onStop={() => {
                  onStopSharing(window.id);
                }}
              />
            )}
            {used.map(({ item, leaving }) => (
              <AgentTag
                key={item.key}
                leaving={leaving}
                onStop={() => {
                  onStop(item.seat);
                }}
                onTakeOver={() => {
                  onTakeOver(window);
                }}
                use={item}
              />
            ))}
          </div>
        </div>
      )
    );
  });
};

/** An agent's use of a window, or its asking for one. */
type Usage = {
  appId: string;
  asking: boolean;
  key: string;
  name: string;
  /** Whether the user took the window from the agent. */
  paused: boolean;
  seat: string;
};

/** What `seat` does with window `appId`, or `undefined` for nothing. */
const usageOf = (seat: Seat, appId: string): Usage | undefined => {
  const asking = seat.asking?.window === appId;
  const paused = seat.taken.includes(appId);
  return asking || paused || seat.holds.includes(appId)
    ? {
        appId,
        asking,
        key: `${seat.id}:${appId}`,
        name: seat.name,
        paused,
        seat: seat.id,
      }
    : undefined;
};

const keyOf = ({ key }: { key: string }): string => key;

const itself = (id: string): string => id;

/**
 * An agent's ring: violet while it drives the window or asks for it, amber
 * while the user has taken it.
 */
const AgentRing = ({
  leaving,
  onLeft,
  outer,
  use,
}: {
  leaving: boolean;
  onLeft: () => void;
  /** Whether a shared window's ring is inside this one. */
  outer: boolean;
  use: Usage;
}) => {
  useLeftAnyway(leaving, onLeft);
  return (
    <div
      className={cx(ringStyles, agentRingStyles)}
      data-agent-ring={use.appId}
      data-asking={use.asking ? "" : undefined}
      data-leaving={leaving ? "" : undefined}
      data-outer={outer ? "" : undefined}
      data-paused={use.paused ? "" : undefined}
      onTransitionEnd={(event) => {
        if (leaving && fadedItself(event)) {
          onLeft();
        }
      }}
    />
  );
};

const SharedRing = ({
  leaving,
  onLeft,
  window,
}: {
  leaving: boolean;
  onLeft: () => void;
  window: string;
}) => {
  useLeftAnyway(leaving, onLeft);
  return (
    <div
      className={cx(ringStyles, sharedRingStyles)}
      data-leaving={leaving ? "" : undefined}
      data-shared-ring={window}
      onTransitionEnd={(event) => {
        if (leaving && fadedItself(event)) {
          onLeft();
        }
      }}
    />
  );
};

/** Whether `event` ends the element's own fade, not one inside it. */
const fadedItself = (event: TransitionEvent): boolean =>
  event.target === event.currentTarget && event.propertyName === "opacity";

/** The button that shares a window in place of the one shared now. */
const ShareOffer = ({
  leaving,
  onLeft,
  onShare,
}: {
  leaving: boolean;
  onLeft: () => void;
  onShare: () => void;
}) => {
  useLeftAnyway(leaving, onLeft);
  return (
    // The dark theme's white button in either theme, over any window.
    <div
      className={offerStyles}
      data-leaving={leaving ? "" : undefined}
      data-tone="overPhoto"
      inert={leaving}
      onTransitionEnd={(event) => {
        if (leaving && fadedItself(event)) {
          onLeft();
        }
      }}
    >
      <Button
        beforeIcon={<ScreencastIcon aria-hidden size={13} weight="bold" />}
        onClick={onShare}
        rounded
        size="sm"
        variant="solid"
      >
        Share this window
      </Button>
    </div>
  );
};

const SharedTag = ({
  leaving,
  onStop,
}: {
  leaving: boolean;
  onStop: () => void;
}) => (
  <Tag
    icon={<ScreencastIcon aria-hidden size={13} weight="bold" />}
    leaving={leaving}
    name="Shared"
    tone="shared"
  >
    <Button
      beforeIcon={<StopIcon aria-hidden size={9} weight="fill" />}
      label="Stop sharing"
      onClick={onStop}
      rounded
      size="xs"
      variant="solid"
    >
      Stop
    </Button>
  </Tag>
);

const AgentTag = ({
  leaving,
  onStop,
  onTakeOver,
  use: { asking, name, paused },
}: {
  leaving: boolean;
  onStop: () => void;
  onTakeOver: () => void;
  use: Usage;
}) => (
  <Tag
    icon={
      paused && !asking ? (
        <PauseIcon aria-hidden size={13} weight="fill" />
      ) : (
        <RobotIcon aria-hidden size={13} weight="bold" />
      )
    }
    leaving={leaving}
    name={tagOf(name, asking, paused)}
    tone={paused && !asking ? "paused" : "agent"}
  >
    {!asking && !paused && (
      <>
        <Button
          data-take-over
          label={`Take over from ${name}`}
          onClick={onTakeOver}
          rounded
          size="xs"
          variant="ghost"
        >
          Take over
        </Button>
        <Button
          beforeIcon={<StopIcon aria-hidden size={9} weight="fill" />}
          label={`Stop ${name}`}
          onClick={onStop}
          rounded
          size="xs"
          variant="solid"
        >
          Stop
        </Button>
      </>
    )}
  </Tag>
);

/** An agent's tag: its name, and whether it asks or is paused. */
const tagOf = (name: string, asking: boolean, paused: boolean): string => {
  if (asking) {
    return `${name} · Asking`;
  } else if (paused) {
    return `${name} · Paused`;
  } else {
    return name;
  }
};

/** A pill naming who a ring is for, with `children`, its buttons, if any. */
const Tag = ({
  children,
  icon,
  leaving,
  name,
  tone,
}: {
  children: ReactNode;
  icon: ReactNode;
  leaving: boolean;
  name: string;
  tone: "agent" | "paused" | "shared";
}) => (
  <div
    aria-label={name}
    className={tagStyles}
    data-leaving={leaving ? "" : undefined}
    data-tag={tone}
    inert={leaving}
    role="group"
  >
    {icon}
    <span className={tagNameStyles}>{name}</span>
    {children !== false && (
      // The dark theme's white button in either theme, on the tag's color.
      <span className={tagButtonsStyles} data-tone="overPhoto">
        {children}
      </span>
    )}
  </div>
);

// The window's box, for its tags to shed their names by its width.
const marksStyles = css({
  containerType: "inline-size",
  pointerEvents: "none",
});

// Outer rings only, which leave the window's pixels alone, like the focus
// glow. Each color is its own layer, crossfading by opacity, so turning amber
// stays on the compositor. Around a window that fills its screen they are off
// it, so they go inside.
const ringStyles = css({
  _starting: { opacity: 0 },
  "[data-inside] > &": {
    "&::before, &::after": { borderRadius: 0 },
  },
  "&::before, &::after": {
    borderRadius: "lg",
    inset: 0,
    position: "absolute",
    transition: "opacity {durations.normal} {easings.out}",
  },
  "&[data-leaving]": {
    opacity: 0,
    transition: "opacity {durations.fast} {easings.in}",
  },
  inset: 0,
  opacity: 1,
  position: "absolute",
  transition: "opacity {durations.normal} {easings.out}",
});

// Wide enough, as `data-outer`, to show around the shared ring over it. The
// violet is brighter in the dark theme, where the fill's violet is too deep to
// read on a dark wallpaper.
const agentRingStyles = css({
  "--ring": {
    _light: "{colors.agent}",
    base: "color-mix(in oklab, {colors.agent} 70%, white)",
  },
  "--ring-width": "{spacing.0.5}",
  "[data-inside] > &": {
    "&::after": {
      boxShadow: "inset 0 0 0 var(--ring-width) {colors.agentPaused}",
    },
    "&::before": {
      boxShadow: "inset 0 0 0 var(--ring-width) var(--ring)",
    },
  },
  "&::after": {
    boxShadow: "0 0 0 var(--ring-width) {colors.agentPaused}",
    content: '""',
    opacity: 0,
  },
  "&::before": {
    boxShadow: "0 0 0 var(--ring-width) var(--ring)",
    content: '""',
  },
  "&[data-outer]": { "--ring-width": "{spacing.1}" },
  "&[data-paused]::after": { opacity: 1 },
  "&[data-paused]::before": { opacity: 0 },
});

const sharedRingStyles = css({
  "[data-inside] > &": {
    "&::before": {
      boxShadow: "inset 0 0 0 {spacing.0.5} {colors.danger}",
    },
  },
  "&::before": {
    boxShadow: "0 0 0 {spacing.0.5} {colors.danger}",
    content: '""',
  },
});

// Straddling the top edge, in its middle, clear of the title and the buttons
// at the bar's ends; just under it in a window that fills its screen.
const tagsStyles = hstack({
  "[data-inside] > &": {
    insetBlockStart: 1.5,
    transform: "translateX(-50%)",
  },
  gap: 1,
  insetBlockStart: 0,
  insetInlineStart: "50%",
  position: "absolute",
  transform: "translate(-50%, -50%)",
  zIndex: 1,
});

// It pops in as a tag does. Its shadow sets it off a white title bar.
const offerStyles = css({
  _starting: { opacity: 0, scale: "0.8" },
  "& button": {
    color: "color-mix(in oklab, {colors.danger} 75%, black)",
    fontSize: "xs",
    fontWeight: "semibold",
  },
  "&[data-leaving]": {
    opacity: 0,
    transition: "opacity {durations.fast} {easings.in}",
  },
  borderRadius: "full",
  boxShadow: "lifted",
  opacity: 1,
  pointerEvents: "auto",
  scale: "1",
  transition:
    "opacity {durations.normal} {easings.out}, scale {durations.springs.bouncy} {easings.springs.bouncy}",
  whiteSpace: "nowrap",
});

// It pops in, and turns amber with its ring. Only its buttons take the
// pointer, so the title bar under the rest still drags.
const tagStyles = hstack({
  _starting: { opacity: 0, scale: "0.8" },
  "&:has(button)": { paddingInlineEnd: 0.75 },
  "&[data-leaving]": {
    opacity: 0,
    transition: "opacity {durations.fast} {easings.in}",
  },
  "&[data-tag=paused]": { backgroundColor: "agentPaused" },
  "&[data-tag=shared]": { backgroundColor: "dangerFill", color: "onDanger" },
  backgroundColor: "agent",
  blockSize: 6.5,
  borderRadius: "full",
  color: "onAgent",
  fontSize: "xs",
  fontWeight: "semibold",
  gap: 1.5,
  opacity: 1,
  paddingInline: 2.5,
  scale: "1",
  transition:
    "background-color {durations.normal} {easings.default}, opacity {durations.normal} {easings.out}, scale {durations.springs.bouncy} {easings.springs.bouncy}",
  whiteSpace: "nowrap",
});

// Gone in a window too narrow for it, sooner beside another tag. A tag with no
// buttons keeps its name, which is all it has.
const tagNameStyles = css({
  "@container (max-width: 15rem)": {
    "&:not(:last-child)": { display: "none" },
  },
  "@container (max-width: 26rem)": {
    "[data-tag]:not(:only-child) > &": {
      "&:not(:last-child)": { display: "none" },
    },
  },
  maxInlineSize: 40,
  overflow: "hidden",
  textOverflow: "ellipsis",
});

const tagButtonsStyles = hstack({
  "& [data-take-over]": {
    backgroundColor: {
      _hover: "color-mix(in oklab, {colors.onAgent} 34%, transparent)",
      base: "color-mix(in oklab, {colors.onAgent} 22%, transparent)",
    },
    color: "onAgent",
  },
  "& button:not([data-take-over])": {
    color: "color-mix(in oklab, {colors.danger} 75%, black)",
  },
  gap: 1,
  pointerEvents: "auto",
  // Clear of the name, so it doesn't read as one with the buttons.
  "span + &": { marginInlineStart: 1.5 },
});
