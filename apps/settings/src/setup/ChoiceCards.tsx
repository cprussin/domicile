import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { ReactNode } from "react";

import { css } from "../../styled-system/css";
import { grid } from "../../styled-system/patterns";

/** One answer. */
export type Choice<Value> = {
  label: string;
  note?: string | undefined;
  /** Drawn over the label. */
  picture?: ReactNode | undefined;
  value: Value;
};

type Props<Value> = {
  /** Names the group. */
  label: string;
  choices: readonly Choice<Value>[];
  /** The answer picked; `undefined` when it is none of these. */
  value: Value | undefined;
  onChange: (value: Value) => void;
};

/** The answers to one of setup's questions, as large cards, two to a row. */
export const ChoiceCards = <Value,>({
  choices,
  label,
  onChange,
  value,
}: Props<Value>) => (
  <RadioGroup<Value | null>
    aria-label={label}
    className={gridStyles}
    onValueChange={(picked) => {
      if (picked !== null) {
        onChange(picked);
      }
    }}
    value={value ?? null}
  >
    {choices.map((choice) => (
      <Radio.Root
        aria-label={choice.label}
        className={cardStyles}
        key={choice.label}
        value={choice.value}
      >
        {choice.picture}
        <span>{choice.label}</span>
        {choice.note !== undefined && (
          <span className={noteStyles}>{choice.note}</span>
        )}
      </Radio.Root>
    ))}
  </RadioGroup>
);

const gridStyles = grid({ columns: 2, gap: 3 });

const cardStyles = css({
  _checked: { borderColor: "accent" },
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: 0.5,
  },
  _hoverEnabled: { backgroundColor: "fillSubtle" },
  alignItems: "stretch",
  backgroundColor: "card",
  border: "2px solid {colors.border}",
  borderRadius: "xl",
  color: "foreground",
  cursor: "pointer",
  display: "flex",
  flexDirection: "column",
  fontWeight: "semibold",
  gap: 1,
  justifyContent: "center",
  minBlockSize: 16,
  paddingBlock: 2.5,
  paddingInline: 4.5,
  textAlign: "start",
  transition:
    "background-color {durations.fast} {easings.out}, border-color {durations.fast} {easings.out}",
});

const noteStyles = css({
  color: "muted",
  fontSize: "sm",
  fontWeight: "normal",
});
