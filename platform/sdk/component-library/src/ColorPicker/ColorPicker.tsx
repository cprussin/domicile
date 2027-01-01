import type { KeyboardEvent, PointerEvent, Ref } from "react";
import { useState } from "react";

import { css } from "../../styled-system/css";
import { Button } from "../Button/Button";
import { Field } from "../Field/Field";
import { Input } from "../Input/Input";
import type { Hsv } from "./hsv";
import { hexToHsv, hsvToHex, parseHex } from "./hsv";
import "../stylesheet";

type Props = {
  onCancel: () => void;
  /** Called with the color, as `#rrggbb`. */
  onPick: (color: string) => void;
  /** Colors to offer as swatches; one with no label goes by its value. */
  options?: readonly { label: string; value: string }[] | undefined;
  /** The saturation and brightness field, which the keyboard starts on. */
  ref?: Ref<HTMLDivElement> | undefined;
  /** The color it starts from, as `#rrggbb`; black for anything else. */
  value: string;
};

/**
 * Any color, by its saturation and brightness, hue or hex. It answers once, by
 * Done, Enter or an option. Goes in a popover or a card of its own.
 */
export const ColorPicker = ({
  onCancel,
  onPick,
  options = [],
  ref,
  value,
}: Props) => {
  const [hsv, setHsv] = useState<Hsv>(() =>
    hexToHsv(parseHex(value) ?? "#000000"),
  );
  const [typed, setTyped] = useState<string | undefined>(undefined);
  const hex = hsvToHex(hsv);
  const done = () => {
    onPick(parseHex(typed ?? hex) ?? hex);
  };

  // Saturation across, brightness up, from where the pointer is.
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const across = (event.clientX - box.left) / Math.max(1, box.width);
    const down = (event.clientY - box.top) / Math.max(1, box.height);
    setTyped(undefined);
    setHsv({
      hue: hsv.hue,
      saturation: clamp(across),
      value: clamp(1 - down),
    });
  };

  return (
    <form
      className={columnStyles}
      onSubmit={(event) => {
        event.preventDefault();
        done();
      }}
    >
      <div
        aria-label="Saturation and brightness"
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={Math.round(hsv.saturation * 100)}
        aria-valuetext={hex}
        className={fieldStyles}
        onKeyDown={(event: KeyboardEvent) => {
          const step = event.shiftKey ? 0.1 : 0.02;
          const moves: Record<string, [number, number]> = {
            ArrowDown: [0, -step],
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, step],
          };
          const move = moves[event.key];
          if (move !== undefined) {
            event.preventDefault();
            setTyped(undefined);
            setHsv({
              hue: hsv.hue,
              saturation: clamp(hsv.saturation + move[0]),
              value: clamp(hsv.value + move[1]),
            });
          }
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          pick(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            pick(event);
          }
        }}
        ref={ref}
        role="slider"
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.hue} 100% 50%))`,
        }}
        tabIndex={0}
      >
        <span
          className={thumbStyles}
          style={{
            backgroundColor: hex,
            insetBlockStart: `${(1 - hsv.value) * 100}%`,
            insetInlineStart: `${hsv.saturation * 100}%`,
          }}
        />
      </div>
      <input
        aria-label="Hue"
        className={hueStyles}
        max={359}
        min={0}
        onChange={(event) => {
          setTyped(undefined);
          setHsv({ ...hsv, hue: Number(event.target.value) });
        }}
        type="range"
        value={Math.round(hsv.hue)}
      />
      {options.length > 0 && (
        <div className={swatchesStyles}>
          {options.map((option) => (
            <button
              aria-label={option.label === "" ? option.value : option.label}
              className={swatchStyles}
              key={option.value}
              onClick={() => {
                onPick(parseHex(option.value) ?? option.value);
              }}
              style={{ backgroundColor: option.value }}
              type="button"
            />
          ))}
        </div>
      )}
      <div className={hexRowStyles}>
        <span
          aria-hidden
          className={swatchStyles}
          style={{ backgroundColor: parseHex(typed ?? hex) ?? hex }}
        />
        <Field label="Hex">
          <Input
            onChange={(event) => {
              const text = event.target.value;
              setTyped(text);
              const parsed = parseHex(text);
              if (parsed !== undefined) {
                setHsv(hexToHsv(parsed));
              }
            }}
            size="sm"
            spellCheck={false}
            value={typed ?? hex}
          />
        </Field>
      </div>
      <footer className={footerStyles}>
        <Button onClick={onCancel} size="sm" variant="outline">
          Cancel
        </Button>
        <Button size="sm" type="submit" variant="accent">
          Done
        </Button>
      </footer>
    </form>
  );
};

const columnStyles = css({
  display: "flex",
  flexDirection: "column",
  gap: 3,
});

const footerStyles = css({
  display: "flex",
  flexDirection: "row-reverse",
  gap: 2,
  justifyContent: "flex-start",
});

const fieldStyles = css({
  _focusVisible: { outlineOffset: 2 },
  aspectRatio: "4 / 3",
  borderRadius: "sm",
  cursor: "crosshair",
  inlineSize: "full",
  minInlineSize: 56,
  position: "relative",
  touchAction: "none",
});

const thumbStyles = css({
  blockSize: 3.5,
  border: "2px solid white",
  borderRadius: "full",
  boxShadow: "0 0 0 1px rgb(0 0 0 / 0.4)",
  inlineSize: 3.5,
  pointerEvents: "none",
  position: "absolute",
  transform: "translate(-50%, -50%)",
});

const hueStyles = css({
  accentColor: "{colors.accent}",
  appearance: "none",
  background:
    "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
  blockSize: 2.5,
  borderRadius: "full",
  inlineSize: "100%",
});

const swatchesStyles = css({
  display: "grid",
  gap: 1.5,
  gridTemplateColumns: "repeat(8, 1fr)",
});

const swatchStyles = css({
  aspectRatio: "1",
  border: "1px solid {colors.border}",
  borderRadius: "sm",
  cursor: "pointer",
  flexShrink: 0,
  inlineSize: 6,
});

const hexRowStyles = css({
  alignItems: "flex-end",
  display: "flex",
  gap: 2,
});

const clamp = (value: number) => Math.max(0, Math.min(1, value));
