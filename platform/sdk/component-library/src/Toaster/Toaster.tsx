import { useDirection } from "@base-ui/react/direction-provider";
import type { ToastObject } from "@base-ui/react/toast";
import { Toast as BaseToast } from "@base-ui/react/toast";
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { useRef } from "react";
import { css } from "../../styled-system/css";
import { Button } from "../Button/Button";
import type { ExtendProps } from "../extend-props";
import { SPRINGS, springEasing } from "../springs";
import type { PointerSample } from "./fling";
import { flingMs, pointerSpeed } from "./fling";
import "../stylesheet";

export const { createToastManager, useToastManager } = BaseToast;

/** A toast manager created outside React, for `Toaster.Provider`. */
export type ToastManager = ReturnType<typeof createToastManager>;

/** Toast types with their own styling. */
export const TYPES = ["danger"] as const;
export type Type = (typeof TYPES)[number];

type Props<Data extends object> = ExtendProps<
  typeof BaseToast.Viewport,
  {
    /** Renders a toast's content. The toaster draws the card around it. */
    children: (toast: ToastObject<Data>) => ReactNode;
    /** Accessible label for the toast region. */
    label: string;
  }
>;

/**
 * A stack of toasts in the top trailing corner of the containing box.
 *
 * Hovering or focusing the stack expands it and pauses the timers. Toasts with
 * a positive `timeout` show a countdown bar. Wraps base-ui's Toast, so the
 * provider and manager are base-ui's.
 */
const ToasterComponent = <Data extends object>({
  children,
  label,
  ...viewportProps
}: Props<Data>) => {
  const { toasts } = useToastManager<Data>();
  return (
    <BaseToast.Viewport
      aria-label={label}
      className={viewportStyles}
      {...viewportProps}
    >
      {drawn(toasts).map((toast) => (
        <ToastRoot key={toast.id} toast={toast}>
          {!leavesUnseen(toast) && children(toast)}
        </ToastRoot>
      ))}
    </BaseToast.Viewport>
  );
};

/**
 * `toasts` without those over the provider's `limit`, which cost as much to
 * keep up as the ones shown. Keeps the first over it, which fades in or out as
 * the ones before it change, and the ones closing in view. base-ui forgets a
 * toast only once it is drawn leaving, so the ones that closed unseen are drawn
 * too, one at a time: all of a flood at once freezes the page.
 */
const drawn = <Data extends object>(
  toasts: readonly ToastObject<Data>[],
): readonly ToastObject<Data>[] => {
  const next = toasts.find(isWaiting);
  const forgotten = toasts.find(leavesUnseen);
  return toasts.filter(
    (toast) =>
      toast === next ||
      toast === forgotten ||
      !(isWaiting(toast) || leavesUnseen(toast)),
  );
};

/** Whether `toast` is over the provider's `limit`, and not closing. */
const isWaiting = ({ limited, transitionStatus }: ToastObject<object>) =>
  limited === true && transitionStatus !== "ending";

/** Whether `toast` closed while over the provider's `limit`, so unseen. */
const leavesUnseen = ({ limited, transitionStatus }: ToastObject<object>) =>
  limited === true && transitionStatus === "ending";

/** How far a press may move and still click; further is a swipe. */
const CLICK_SLOP = 5;

/** Where a press on a toast started. */
type Press = { target: EventTarget; x: number; y: number };

/** How long a toast swiped away from rest takes to leave: the snappy spring. */
const RELEASED_AT_REST_MS = Number.parseFloat(
  springEasing(SPRINGS.snappy).duration,
);

/**
 * One toast: its card, its content and its countdown.
 *
 * The swipe captures the pointer on this root, so the browser sends a press's
 * click here rather than to what was pressed. A press that barely moved is
 * clicked again on the element it started on.
 */
const ToastRoot = <Data extends object>({
  children,
  toast,
}: {
  children: ReactNode;
  toast: ToastObject<Data>;
}) => {
  const press = useRef<Press>(undefined);
  const moves = useRef<readonly PointerSample[]>([]);
  const trailing = useDirection() === "rtl" ? "left" : "right";
  return (
    <BaseToast.Root
      className={rootStyles}
      data-toast=""
      onClick={(event) => {
        const start = press.current;
        if (
          start !== undefined &&
          event.target === event.currentTarget &&
          start.target !== event.currentTarget &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) <=
            CLICK_SLOP
        ) {
          start.target.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              button: event.button,
              cancelable: true,
              clientX: event.clientX,
              clientY: event.clientY,
            }),
          );
        }
      }}
      onPointerDown={(event) => {
        press.current = {
          target: event.target,
          x: event.clientX,
          y: event.clientY,
        };
        moves.current = [sampleOf(event)];
      }}
      onPointerMove={(event) => {
        moves.current = [...moves.current.slice(-1), sampleOf(event)];
      }}
      // Set on every release: base-ui decides on the same release whether
      // it was a swipe.
      onPointerUp={(event) => {
        const flung = flingMs(
          event.currentTarget.offsetWidth,
          pointerSpeed(moves.current),
          RELEASED_AT_REST_MS,
        );
        event.currentTarget.style.setProperty(
          "--toast-fling",
          `${String(Math.round(flung))}ms`,
        );
      }}
      swipeDirection={[trailing, "up"]}
      toast={toast}
    >
      <BaseToast.Content className={contentStyles}>
        {children}
      </BaseToast.Content>
      {toast.timeout !== undefined && toast.timeout > 0 && (
        <span
          aria-hidden
          className={countdownStyles}
          data-toast-countdown=""
          // Not a token: the bar must end when the toast does.
          style={{ "--toast-timeout": `${toast.timeout}ms` } as CSSProperties}
        />
      )}
    </BaseToast.Root>
  );
};

/** The toast's title, which names it to screen readers. Unstyled. */
const Title = (props: ExtendProps<typeof BaseToast.Title, object>) => (
  <BaseToast.Title render={<span />} {...props} />
);

/** The toast's description, which describes it to screen readers. Unstyled. */
const Description = (
  props: ExtendProps<typeof BaseToast.Description, object>,
) => <BaseToast.Description render={<span />} {...props} />;

export const Toaster = Object.assign(ToasterComponent, {
  Description,
  Provider: BaseToast.Provider,
  Title,
});

/** A toast's button: what it says, and what it does. */
export type ToastAction = { label: string; onClick: () => void };

/** What a {@link TextToaster}'s toast carries besides its words. */
export type TextToastData = { action?: ToastAction | undefined };

/**
 * A toaster of toasts that say only a title and, under it, an optional
 * description, in the top trailing corner of the window. One whose `data` is a
 * {@link TextToastData} with an `action` has a button too, which closes it.
 */
export const TextToaster = ({ label }: { label: string }) => (
  <div className={textAreaStyles}>
    <ToasterComponent<TextToastData> label={label}>
      {(toast) => (
        <div className={textStyles}>
          <div className={wordsStyles}>
            <span className={textTitleStyles}>
              <Title>{toast.title}</Title>
            </span>
            {toast.description !== undefined && (
              <span className={textDescriptionStyles}>
                <Description>{toast.description}</Description>
              </span>
            )}
          </div>
          {toast.data?.action !== undefined && (
            <ActionButton action={toast.data.action} toast={toast.id} />
          )}
        </div>
      )}
    </ToasterComponent>
  </div>
);

/** The button of toast `toast`. */
const ActionButton = ({
  action: { label, onClick },
  toast,
}: {
  action: ToastAction;
  toast: string;
}) => {
  const { close } = useToastManager();
  return (
    <Button
      onClick={() => {
        onClick();
        close(toast);
      }}
      size="sm"
      variant="primary"
    >
      {label}
    </Button>
  );
};

const textAreaStyles = css({
  inlineSize: 96,
  insetBlockStart: 4,
  insetInlineEnd: 4,
  position: "fixed",
  zIndex: "toast",
});

const textStyles = css({
  alignItems: "center",
  display: "flex",
  gap: 3,
  paddingBlock: 3,
  paddingInline: 4,
});

const wordsStyles = css({
  alignItems: "flex-start",
  display: "flex",
  flex: 1,
  flexDirection: "column",
  gap: 0.5,
  minInlineSize: 0,
});

const textTitleStyles = css({
  color: "foreground",
  fontSize: "sm",
  fontWeight: "semibold",
});

const textDescriptionStyles = css({
  color: "muted",
  fontSize: "xs",
});

// Stacks below modal panels so a toast never covers an open dialog.
const viewportStyles = css({
  inlineSize: "min({spacing.96}, 100%)",
  insetBlockStart: 0,
  insetInlineEnd: 0,
  outlineStyle: "none",
  position: "absolute",
  zIndex: "toast",
});

// Positioned from base-ui's custom properties (`--toast-index`,
// `--toast-offset-y`, swipe movement). Collapsed, cards behind the front one
// shrink, peek below it and take its height. Expanded, each card has its own
// height and a gap.
const rootStyles = css({
  // Covers the gap between expanded cards so the pointer moving between them
  // doesn't collapse the stack.
  _after: {
    blockSize: "calc(var(--gap) + 1px)",
    content: '""',
    insetBlockStart: "100%",
    insetInline: 0,
    position: "absolute",
  },
  _focusVisible: {
    outlineColor: "accent",
  },
  _rtl: { "--forward": "-1" },
  // `translateX` is physical: a transform takes no logical direction.
  "--forward": "1",
  "--gap": "{spacing.2.5}",
  "--height": "var(--toast-frontmost-height, var(--toast-height))",
  "--offset-y":
    "calc(var(--toast-offset-y) + var(--toast-index) * var(--gap) + var(--toast-swipe-movement-y))",
  "--peek": "{spacing.2.5}",
  "--scale": "calc(max(0, 1 - var(--toast-index) * 0.06))",
  "--shrink": "calc(1 - var(--scale))",
  "&[data-ending-style]": {
    opacity: 0,
    transition:
      "transform {durations.springs.snappy} {easings.springs.snappy}, opacity {durations.fast} {easings.in}",
  },
  "&[data-ending-style]:is([data-swipe-direction=left], [data-swipe-direction=right])":
    {
      transform:
        "translateX(calc(var(--toast-swipe-movement-x) + var(--forward) * (100% + {spacing.6}))) translateY(var(--offset-y))",
    },
  // Exit toward the trailing edge, or in the swipe direction if swiped.
  "&[data-ending-style]:not([data-swipe-direction])": {
    transform:
      "translateX(calc(var(--forward) * (100% + {spacing.6}))) translateY(var(--offset-y))",
  },
  // A swiped toast keeps the speed it was let go at; see `--toast-fling`.
  "&[data-ending-style][data-swipe-direction]": {
    transition:
      "transform var(--toast-fling) {easings.linear}, opacity var(--toast-fling) {easings.linear}",
  },
  "&[data-ending-style][data-swipe-direction=up]": {
    transform: "translateY(calc(var(--toast-swipe-movement-y) - 150%))",
  },
  "&[data-expanded]": {
    blockSize: "var(--toast-height)",
    transform:
      "translateX(var(--toast-swipe-movement-x)) translateY(var(--offset-y))",
  },
  // Over the provider's `limit`: hidden, but drawn so it can fade; see `drawn`.
  "&[data-limited]": {
    opacity: 0,
  },
  "&[data-starting-style]": {
    transform: "translateX(calc(var(--forward) * (100% + {spacing.6})))",
  },
  "&[data-type=danger]": {
    borderColor: "color-mix(in oklab, {colors.danger} 55%, transparent)",
    boxShadow:
      "{shadows.lifted}, 0 0 0 1px color-mix(in oklab, {colors.danger} 25%, transparent)",
  },
  backdropFilter: "blur({spacing.4})",
  backgroundColor: "color-mix(in oklab, {colors.card} 80%, transparent)",
  blockSize: "var(--height)",
  border: "1px solid {colors.glassEdge}",
  borderRadius: "2xl",
  boxShadow: "lifted",
  boxSizing: "border-box",
  color: "foreground",
  cursor: "default",
  inlineSize: "100%",
  insetBlockStart: 0,
  insetInlineEnd: 0,
  overflow: "hidden",
  position: "absolute",
  transform:
    "translateX(var(--toast-swipe-movement-x)) translateY(calc(var(--toast-swipe-movement-y) + var(--toast-index) * var(--peek) + var(--shrink) * var(--height))) scale(var(--scale))",
  transformOrigin: "top center",
  // main-thread animation: the stack takes the front toast's height, from base-
  // ui's `--height`, once per toast.
  transition:
    "transform {durations.springs.smooth} {easings.springs.smooth}, opacity {durations.slow} {easings.outQuart}, height {durations.fast} {easings.out}",
  userSelect: "none",
  zIndex: "calc(1000 - var(--toast-index))",
});

// Hides the content of cards behind the front one while collapsed, since
// they take the front card's height and would be cut off.
const contentStyles = css({
  "&[data-behind]": {
    opacity: 0,
  },
  "&[data-expanded]": {
    opacity: 1,
  },
  transition: "opacity {durations.normal} {easings.outQuart}",
});

// The countdown bar. It pauses while expanded, matching base-ui's timers.
// Uses physical `left` and `to right` because `linear-gradient` and
// `transform-origin` have no logical keywords.
const countdownStyles = css({
  _rtl: { "--toward": "left", transformOrigin: "right" },
  "--toward": "right",
  // Only the front card shows its bar while collapsed.
  "[data-behind] ~ &": {
    opacity: 0,
  },
  "[data-expanded] > &": {
    animationPlayState: "paused",
  },
  "[data-type=danger] > &": {
    backgroundImage:
      "linear-gradient(to var(--toward), transparent, {colors.danger})",
  },
  animationDuration: "var(--toast-timeout)",
  animationFillMode: "forwards",
  animationName: "toastCountdown",
  animationTimingFunction: "linear",
  backgroundImage:
    "linear-gradient(to var(--toward), transparent, {colors.accent})",
  blockSize: 0.5,
  insetBlockEnd: 0,
  insetInline: 0,
  position: "absolute",
  transformOrigin: "left",
  transition: "opacity {durations.normal} {easings.outQuart}",
});

/** Where and when a pointer event on a toast happened. */
const sampleOf = (event: PointerEvent): PointerSample => ({
  time: event.timeStamp,
  x: event.clientX,
  y: event.clientY,
});
