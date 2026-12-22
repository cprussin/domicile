import { css } from "../styled-system/css";
import type { Choice } from "./option-row";

type Props = {
  label: string;
  choices: readonly Choice[];
  value: string | undefined;
  onChange: (id: string) => void;
};

/** A few choices side by side, one of them picked. */
export const Segments = ({ choices, label, onChange, value }: Props) => (
  <fieldset aria-label={label} className={groupStyles}>
    {choices.map((choice) => (
      <label className={choiceStyles} key={choice.id}>
        <input
          checked={choice.id === value}
          className={inputStyles}
          name={label}
          onChange={() => {
            onChange(choice.id);
          }}
          type="radio"
        />
        {choice.label}
      </label>
    ))}
  </fieldset>
);

const groupStyles = css({
  backgroundColor: "fill",
  borderRadius: "lg",
  borderStyle: "none",
  display: "grid",
  gap: 0.5,
  gridAutoColumns: "auto",
  gridAutoFlow: "column",
  inlineSize: "100%",
  margin: 0,
  minInlineSize: 0,
  padding: 0.5,
});

const choiceStyles = css({
  "&:has(:checked)": {
    backgroundColor: "raised",
    boxShadow: "0 0 0 1px {colors.divider}",
    color: "foreground",
  },
  "&:has(:focus-visible)": {
    outline: "{spacing.0.5} solid {colors.accent}",
  },
  alignItems: "center",
  blockSize: 7,
  borderRadius: "md",
  color: { _hover: "foreground", base: "muted" },
  cursor: "pointer",
  display: "flex",
  fontSize: "ui",
  justifyContent: "center",
  paddingInline: 1.5,
  position: "relative",
  whiteSpace: "nowrap",
});

// Covers its label unseen, so the browser's own keys and names still work.
const inputStyles = css({
  appearance: "none",
  cursor: "pointer",
  inset: 0,
  margin: 0,
  outline: "none",
  position: "absolute",
});
