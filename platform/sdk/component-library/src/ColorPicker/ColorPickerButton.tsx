import { useState } from "react";

import { css } from "../../styled-system/css";
import { dotStyles, swatchStyles } from "../_control/swatch";
import { Popover } from "../Popover/Popover";
import { ColorPicker } from "./ColorPicker";
import "../stylesheet";

type Props = {
  /** Names the button, and the picker it opens. */
  label: string;
  onPick: (color: string) => void;
  /** Whether `value` was picked here, rather than beside it. */
  picked: boolean;
  /** The color in use, as `#rrggbb`, which the picker starts from. */
  value: string;
};

/**
 * A swatch that opens a {@link ColorPicker}, to end a `ToggleGroup` of swatches
 * with any other color. It is a rainbow until a color is `picked` with it. While
 * the picker is open it keeps its keys and presses from what is around it.
 */
export const ColorPickerButton = ({ label, onPick, picked, value }: Props) => {
  const [open, setOpen] = useState(false);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keeps the open picker's keys from the page's shortcuts
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: as above
    <span
      className={rootStyles}
      onKeyDown={(event) => {
        if (open) {
          event.stopPropagation();
          // The page doesn't hear it, so nothing else closes the picker.
          if (event.key === "Escape") {
            setOpen(false);
          }
        }
      }}
    >
      <Popover
        label={label}
        modal
        onOpenChange={setOpen}
        open={open}
        tooltip={label}
        trigger={
          <button
            aria-label={picked ? `${label}, ${value}` : label}
            className={swatchStyles}
            data-picked={picked ? "" : undefined}
            type="button"
          >
            <span
              className={dotStyles}
              style={{ background: picked ? value : RAINBOW }}
            />
          </button>
        }
      >
        <ColorPicker
          onCancel={() => {
            setOpen(false);
          }}
          onPick={(color) => {
            setOpen(false);
            onPick(color);
          }}
          value={value}
        />
      </Popover>
    </span>
  );
};

const RAINBOW =
  "conic-gradient(#ef4444, #f59e0b, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)";

const rootStyles = css({ display: "inline-flex" });
