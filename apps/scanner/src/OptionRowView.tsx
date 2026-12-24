import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Select } from "@domicile-desktop/sdk-component-library/Select";
import { Slider } from "@domicile-desktop/sdk-component-library/Slider";
import { Switch } from "@domicile-desktop/sdk-component-library/Switch";
import type { ReactNode } from "react";
import { useState } from "react";

import { css, cva } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { Figure } from "./Figure";
import type { OptionRow } from "./option-row";
import { ControlKind } from "./option-row";
import { Segments } from "./Segments";

type Props = {
  row: OptionRow;
  /** Where the row stands, for a search's result. */
  place?: string | undefined;
  /** The controls that need more than their row, where there are any. */
  area?: ReactNode;
  levels?: ReactNode;
};

/** One setting: its name and hint, and the control that changes it. */
export const OptionRowView = ({ area, levels, place, row }: Props) => {
  const { disabled = false, hint, onAutomatic, title } = row;
  return (
    <div
      className={rowStyles({ stacked: isStacked(row) })}
      data-disabled={disabled ? "" : undefined}
      data-row=""
    >
      <div className={textStyles}>
        <span className={titleStyles}>{title}</span>
        {(hint ?? place) !== undefined && (
          <span className={hintStyles}>{hint ?? place}</span>
        )}
      </div>
      <div className={controlStyles}>
        {onAutomatic !== undefined && (
          <Button
            label={`Set ${title} automatically`}
            onClick={onAutomatic}
            size="xs"
            variant="ghost"
          >
            Auto
          </Button>
        )}
        <RowControl area={area} levels={levels} row={row} />
      </div>
    </div>
  );
};

/** Whether the control is too wide to stand beside its name. */
const isStacked = ({ control }: OptionRow): boolean => {
  switch (control.kind) {
    case ControlKind.Area:
    case ControlKind.Levels:
    case ControlKind.Segments:
    case ControlKind.Slide:
    case ControlKind.Text: {
      return true;
    }
    case ControlKind.Figure:
    case ControlKind.Pick:
    case ControlKind.Press:
    case ControlKind.Switch: {
      return false;
    }
  }
};

const RowControl = ({
  area,
  levels,
  row: { control, disabled = false, title },
}: Omit<Props, "place">) => {
  switch (control.kind) {
    case ControlKind.Area: {
      return area;
    }
    case ControlKind.Levels: {
      return levels;
    }
    case ControlKind.Segments: {
      return (
        <Segments
          choices={control.choices}
          label={title}
          onChange={control.onChange}
          value={control.value}
        />
      );
    }
    case ControlKind.Pick: {
      return (
        <Select
          aria-label={title}
          disabled={disabled}
          onValueChange={(id) => {
            if (id !== null) {
              control.onChange(id);
            }
          }}
          options={control.choices.map(({ id, label }) => ({
            label,
            value: id,
          }))}
          size="sm"
          value={control.value ?? null}
          width={36}
        />
      );
    }
    case ControlKind.Slide: {
      const { max, min, onChange, step, unit, value } = control;
      return (
        <div className={slideStyles}>
          <Slider
            disabled={disabled}
            label={title}
            max={max}
            min={min}
            onValueChange={onChange}
            value={value}
          />
          <Figure
            disabled={disabled}
            label={`${title}, number`}
            max={max}
            min={min}
            onChange={onChange}
            step={step}
            unit={unit}
            value={value}
          />
        </div>
      );
    }
    case ControlKind.Figure: {
      const { max, min, onChange, step, unit, value } = control;
      return (
        <Figure
          disabled={disabled}
          label={title}
          max={max}
          min={min}
          onChange={onChange}
          step={step}
          unit={unit}
          value={value}
        />
      );
    }
    case ControlKind.Switch: {
      return (
        <Switch
          checked={control.on}
          disabled={disabled}
          hideLabel
          label={title}
          onCheckedChange={control.onChange}
        />
      );
    }
    case ControlKind.Text: {
      return (
        <TextControl
          disabled={disabled}
          empty={control.empty}
          label={title}
          onChange={control.onChange}
          secret={control.secret}
          value={control.value}
        />
      );
    }
    case ControlKind.Press: {
      return (
        <Button
          disabled={disabled}
          label={`${control.label} ${title}`}
          onClick={control.onPress}
          size="sm"
          variant="outline"
        >
          {control.label}
        </Button>
      );
    }
  }
};

type TextProps = {
  disabled: boolean;
  empty: string | undefined;
  secret: boolean;
  label: string;
  value: string;
  onChange: (value: string) => void;
};

/** Text taken when the field is left or on Enter, not at every letter. */
const TextControl = ({
  disabled,
  empty,
  label,
  onChange,
  secret,
  value,
}: TextProps) => {
  const [typed, setTyped] = useState<string>();
  return (
    <Input
      aria-label={label}
      disabled={disabled}
      onBlur={() => {
        if (typed !== undefined && typed !== value) {
          onChange(typed);
        }
        setTyped(undefined);
      }}
      onChange={(event) => {
        setTyped(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
      }}
      placeholder={empty}
      size="sm"
      type={secret ? "password" : "text"}
      value={typed ?? value}
    />
  );
};

const rowStyles = cva({
  base: flex.raw({
    "&:first-child": { borderBlockStart: "none", paddingBlockStart: 0 },
    "&:last-child": { paddingBlockEnd: 0 },
    "&[data-disabled]": { opacity: "disabled" },
    align: "center",
    borderBlockStart: "1px solid {colors.divider}",
    gap: 3,
    justify: "space-between",
    minBlockSize: 8,
    paddingBlock: 2.5,
  }),
  variants: {
    stacked: {
      false: {},
      true: {
        alignItems: "stretch",
        flexDirection: "column",
        gap: 2,
      },
    },
  },
});

const textStyles = flex({
  direction: "column",
  gap: 0.5,
  minInlineSize: 0,
});

const titleStyles = css({
  color: "foreground",
  fontSize: "sm",
  overflowWrap: "anywhere",
});

const hintStyles = css({
  color: "muted",
  fontSize: "ui",
  lineHeight: "normal",
});

const controlStyles = flex({
  align: "center",
  flexShrink: 0,
  gap: 1,
  justify: "flex-end",
  maxInlineSize: "100%",
});

const slideStyles = flex({
  align: "center",
  color: "muted",
  gap: 2,
  inlineSize: "100%",
});
