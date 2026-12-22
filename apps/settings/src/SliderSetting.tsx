import { Slider } from "@domicile-desktop/sdk-component-library/Slider";
import { useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { ConfigPath } from "./config-document";
import { SettingRow } from "./SettingRow";

type Props = {
  disabled: boolean;
  /** What the slider's start and end mean, such as Slow and Fast. */
  ends: readonly [start: string, end: string];
  max: number;
  min: number;
  onCommit: (value: number) => void;
  /** Where the setting is in the config. */
  path: ConfigPath;
  step: number;
  title: string;
  value: number;
};

/** A setting on a scale. It is written once the thumb is let go. */
export const SliderSetting = ({
  disabled,
  ends: [start, end],
  max,
  min,
  onCommit,
  path,
  step,
  title,
  value,
}: Props) => {
  const [dragged, setDragged] = useState<number | undefined>(undefined);
  return (
    <SettingRow path={path} title={title}>
      <span className={scaleStyles}>
        <span aria-hidden className={endStyles}>
          {start}
        </span>
        <Slider
          disabled={disabled}
          label={title}
          max={max}
          min={min}
          onValueChange={setDragged}
          onValueCommitted={(committed) => {
            setDragged(undefined);
            onCommit(committed);
          }}
          step={step}
          value={dragged ?? Math.min(max, Math.max(min, value))}
        />
        <span aria-hidden className={endStyles}>
          {end}
        </span>
      </span>
    </SettingRow>
  );
};

const scaleStyles = flex({
  align: "center",
  color: "accent",
  gap: 3,
  inlineSize: 64,
  maxInlineSize: "100%",
});

const endStyles = css({ color: "muted", fontSize: "xs" });
