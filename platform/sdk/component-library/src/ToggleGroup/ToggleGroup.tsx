import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup as BaseToggleGroup } from "@base-ui/react/toggle-group";
import type { ReactNode } from "react";
import { css, cx } from "../../styled-system/css";
import { control } from "../../styled-system/recipes";
import type { ExtendProps } from "../extend-props";
import { Tooltip } from "../Tooltip/Tooltip";
import "../stylesheet";

/** One button of a {@link ToggleGroup}. */
export type ToggleOption<Value> = {
  /** Drawn in place of the label, which a tooltip then shows. */
  icon?: ReactNode | undefined;
  /** Its text, or with `icon` or `swatch` the name of what it draws. */
  label: string;
  /** A CSS color drawn as a dot in place of the label. */
  swatch?: string | undefined;
  value: Value;
};

type Props<Value> = ExtendProps<
  typeof BaseToggleGroup,
  {
    /** Names the group. */
    label: string;
    /** The option picked; `undefined` when the picked one is pressed again. */
    onValueChange: (value: Value | undefined) => void;
    options: readonly ToggleOption<Value>[];
    value: Value | undefined;
  }
>;

/**
 * A row of buttons of which at most one is pressed, such as a drawing tool or
 * a color. Pressing the pressed one picks none.
 */
export const ToggleGroup = <Value,>({
  label,
  onValueChange,
  options,
  value,
  ...groupProps
}: Props<Value>) => (
  <BaseToggleGroup
    aria-label={label}
    className={groupStyles}
    {...groupProps}
    onValueChange={([pressed]) => {
      onValueChange(
        pressed === undefined ? undefined : optionAt(options, pressed).value,
      );
    }}
    value={options.flatMap((option, index) =>
      option.value === value ? [String(index)] : [],
    )}
  >
    {options.map((option, index) => (
      <Option key={option.label} {...option} value={String(index)} />
    ))}
  </BaseToggleGroup>
);

/** One button, which `value` names to base-ui. */
const Option = ({ icon, label, swatch, value }: ToggleOption<string>) => {
  if (swatch !== undefined) {
    return (
      <Toggle aria-label={label} className={swatchStyles} value={value}>
        <span className={dotStyles} style={{ backgroundColor: swatch }} />
      </Toggle>
    );
  } else if (icon === undefined) {
    return (
      <Toggle
        className={cx(control({ size: "sm" }), toggleStyles)}
        value={value}
      >
        {label}
      </Toggle>
    );
  } else {
    return (
      <Tooltip
        content={label}
        trigger={
          <Toggle
            aria-label={label}
            className={cx(
              control({ size: "sm" }),
              toggleStyles,
              iconToggleStyles,
            )}
            value={value}
          >
            {icon}
          </Toggle>
        }
      />
    );
  }
};

const groupStyles = css({
  alignItems: "center",
  display: "inline-flex",
  gap: 0.5,
});

const toggleStyles = css({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: 0,
  },
  _hover: { backgroundColor: "fillSubtle", color: "foreground" },
  "&[data-pressed]": { backgroundColor: "fillSelected", color: "foreground" },
  backgroundColor: "transparent",
  border: "1px solid transparent",
  color: "muted",
  cursor: "pointer",
  transition:
    "background-color {durations.fast} {easings.default}, color {durations.fast} {easings.default}",
});

// As wide as a control is tall, around an icon a size up from the text.
const iconToggleStyles = css({
  aspectRatio: "square",
  fontSize: "md",
  justifyContent: "center",
  paddingInline: 0,
});

// A ring around a dot of its color, lit when pressed.
const swatchStyles = css({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: 0,
  },
  _hover: { borderColor: "muted" },
  "&[data-pressed]": { borderColor: "foreground" },
  alignItems: "center",
  backgroundColor: "transparent",
  blockSize: 6,
  border: "{spacing.0.5} solid transparent",
  borderRadius: "full",
  cursor: "pointer",
  display: "inline-flex",
  flexShrink: 0,
  inlineSize: 6,
  justifyContent: "center",
  padding: 0,
  transition: "border-color {durations.fast} {easings.default}",
});

const dotStyles = css({
  blockSize: 3.5,
  borderRadius: "full",
  inlineSize: 3.5,
});

/** The option base-ui's `pressed` value names: its index. */
const optionAt = <Value,>(
  options: readonly ToggleOption<Value>[],
  pressed: string,
): ToggleOption<Value> => {
  const option = options[Number(pressed)];
  if (option === undefined) {
    throw new Error(`no toggle option ${pressed}`);
  } else {
    return option;
  }
};
