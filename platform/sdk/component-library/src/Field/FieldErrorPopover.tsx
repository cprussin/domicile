import { Field as BaseField } from "@base-ui/react/field";
import { Popover as BasePopover } from "@base-ui/react/popover";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { css } from "../../styled-system/css";
import { WithinBoundary } from "../PopupBoundary/PopupBoundary";
import { STYLED_ROOT } from "../styled-root";

type Props = {
  anchor: HTMLElement | undefined;
  error: ReactNode;
};

/**
 * A Field's error tooltip, to the right of `anchor`. Open while `error` is
 * defined.
 */
export const FieldErrorPopover = ({ anchor, error }: Props) => {
  // Keeps the last error so the text stays visible during the close
  // animation.
  const [shownError, setShownError] = useState<ReactNode>(error);
  useEffect(() => {
    if (error !== undefined) {
      setShownError(error);
    }
  }, [error]);
  return (
    <BasePopover.Root open={error !== undefined}>
      <BasePopover.Portal {...STYLED_ROOT}>
        <WithinBoundary>
          {(boundary) => (
            <BasePopover.Positioner
              align="center"
              anchor={anchor}
              collisionAvoidance={{
                align: "none",
                fallbackAxisSide: "none",
                side: "none",
              }}
              collisionBoundary={boundary}
              side="inline-end"
              sideOffset={8}
            >
              <BasePopover.Popup
                aria-label="Error"
                className={popupStyles}
                // Focus stays in the control, which the user may be typing in.
                finalFocus={false}
                initialFocus={false}
              >
                <BasePopover.Arrow className={arrowStyles} />
                <BaseField.Error className={errorStyles} match={true}>
                  {shownError}
                </BaseField.Error>
              </BasePopover.Popup>
            </BasePopover.Positioner>
          )}
        </WithinBoundary>
      </BasePopover.Portal>
    </BasePopover.Root>
  );
};

const errorStyles = css({ margin: 0 });

// Fades, slides and scales out of the control's trailing edge.
//
// Both `_starting` and `[data-starting-style]` are set: `@starting-style` is
// unreliable for portaled elements, and base-ui's attribute covers that.
const popupStyles = css({
  _rtl: { "--forward": "-1", transformOrigin: "right center" },
  _starting: {
    opacity: 0,
    scale: "0.7",
    translate: "calc(var(--forward) * -1 * {spacing.4}) 0",
  },
  "--forward": "1",
  "&[data-ending-style]": {
    opacity: 0,
    scale: "0.7",
    translate: "calc(var(--forward) * -1 * {spacing.4}) 0",
  },
  "&[data-starting-style]": {
    opacity: 0,
    scale: "0.7",
    translate: "calc(var(--forward) * -1 * {spacing.4}) 0",
  },
  backgroundColor: "danger",
  borderRadius: "sm",
  boxShadow: "md",
  color: "background",
  fontSize: "xs",
  fontVariantNumeric: "tabular-nums",
  fontWeight: "normal",
  letterSpacing: "normal",
  lineHeight: "normal",
  maxInlineSize: "min({spacing.80}, var(--available-width))",
  opacity: 1,
  outlineStyle: "none",
  paddingBlock: 1.5,
  paddingInline: 2,
  position: "relative",
  scale: "1",
  transformOrigin: "left center",
  transition:
    "opacity {durations.normal} {easings.out}, scale {durations.normal} {easings.out}, translate {durations.normal} {easings.out}",
  translate: "0 0",
});

// A triangle that points at the control. The polygons assume
// `side: "inline-end"`, which the positioner locks by disabling side collision
// avoidance. For other sides, derive the clip-path from base-ui's
// `[data-side]`.
//
// base-ui sets only `top` for an arrow at a side; `insetInlineEnd: 100%` places
// it outside the popup's leading edge. It has no animation of its own so it
// moves with the popup.
const arrowStyles = css({
  _rtl: { clipPath: "polygon(0 0, 0 100%, 100% 50%)" },
  backgroundColor: "danger",
  blockSize: 2.5,
  clipPath: "polygon(100% 0, 100% 100%, 0 50%)",
  inlineSize: 2,
  insetInlineEnd: "100%",
});
