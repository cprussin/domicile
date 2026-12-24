import { useState } from "react";

import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  /** What the number is rounded to a multiple of. */
  step?: number | undefined;
  unit?: string | undefined;
  disabled?: boolean | undefined;
  onChange: (value: number) => void;
};

/**
 * A number to read or type over. It is taken when the field is left or on
 * Enter, kept from `min` to `max`; anything but a number leaves it as it was.
 */
export const Figure = ({
  disabled = false,
  label,
  max,
  min,
  onChange,
  step,
  unit,
  value,
}: Props) => {
  const [typed, setTyped] = useState<string>();
  return (
    <span className={figureStyles}>
      <input
        aria-label={label}
        className={inputStyles}
        disabled={disabled}
        inputMode="decimal"
        onBlur={() => {
          const number = rounded(Number(typed), step);
          if (
            typed !== undefined &&
            typed.trim() !== "" &&
            Number.isFinite(number) &&
            number !== value
          ) {
            onChange(Math.min(max, Math.max(min, number)));
          }
          setTyped(undefined);
        }}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
        onFocus={(event) => {
          event.target.select();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
        value={typed ?? String(value)}
      />
      {unit}
    </span>
  );
};

const rounded = (number: number, step: number | undefined): number =>
  step === undefined ? number : Math.round(number / step) * step;

const figureStyles = hstack({
  color: "muted",
  flexShrink: 0,
  fontSize: "ui",
  gap: 0.5,
});

const inputStyles = css({
  _disabled: { color: "muted" },
  _focus: { borderColor: "accent" },
  _hover: { borderColor: "border" },
  background: "none",
  blockSize: 6,
  border: "1px solid transparent",
  borderRadius: "sm",
  color: "foreground",
  font: "inherit",
  fontVariantNumeric: "tabular-nums",
  inlineSize: 13,
  outline: "none",
  paddingInline: 1,
  textAlign: "end",
});
