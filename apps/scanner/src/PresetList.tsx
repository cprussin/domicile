import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import type { Icon } from "@phosphor-icons/react";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { FilmStripIcon } from "@phosphor-icons/react/dist/ssr/FilmStrip";
import { ImagesIcon } from "@phosphor-icons/react/dist/ssr/Images";
import { ReceiptIcon } from "@phosphor-icons/react/dist/ssr/Receipt";
import { StarIcon } from "@phosphor-icons/react/dist/ssr/Star";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";

import { css } from "../styled-system/css";
import { flex, hstack } from "../styled-system/patterns";
import type { Preset } from "./presets";
import { isOwn } from "./presets";

type Props = {
  chosen: Preset;
  presets: readonly Preset[];
  onChoose: (preset: Preset) => void;
  onRemove: (preset: Preset) => void;
};

/** What to scan: the app's presets, then the user's. */
export const PresetList = ({ chosen, onChoose, onRemove, presets }: Props) => (
  <ul className={listStyles}>
    {presets.map((preset) => {
      const Glyph = ICONS[preset.id] ?? StarIcon;
      return (
        <li className={itemStyles} key={preset.id}>
          <button
            aria-current={preset.id === chosen.id ? "true" : undefined}
            className={presetStyles}
            onClick={() => {
              onChoose(preset);
            }}
            type="button"
          >
            <Glyph size={18} />
            <span className={textStyles}>
              {preset.name}
              <span className={hintStyles}>{preset.hint}</span>
            </span>
          </button>
          {isOwn(preset) && (
            <span className={removeStyles}>
              <IconButton
                label={`Delete the preset ${preset.name}`}
                onClick={() => {
                  onRemove(preset);
                }}
                size="sm"
              >
                <TrashIcon size={12} />
              </IconButton>
            </span>
          )}
        </li>
      );
    })}
  </ul>
);

const ICONS: Readonly<Record<string, Icon>> = {
  document: FileTextIcon,
  film: FilmStripIcon,
  photo: ImagesIcon,
  receipt: ReceiptIcon,
};

const listStyles = flex({
  direction: "column",
  gap: 0.5,
  listStyle: "none",
  margin: 0,
  padding: 0,
});

const itemStyles = css({ position: "relative" });

const presetStyles = hstack({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
  "& svg": { color: "muted", flexShrink: 0 },
  "&[aria-current]": {
    backgroundColor: "accentTint",
    fontWeight: "medium",
  },
  "&[aria-current] svg": { color: "accent" },
  backgroundColor: { _hover: "fillSubtle", base: "transparent" },
  borderRadius: "lg",
  borderStyle: "none",
  color: "foreground",
  cursor: "pointer",
  font: "inherit",
  fontSize: "ui",
  gap: 2.5,
  inlineSize: "100%",
  paddingBlock: 1.5,
  paddingInline: 2.5,
  textAlign: "start",
});

const textStyles = flex({
  direction: "column",
  gap: 0.5,
  lineHeight: "tight",
  minInlineSize: 0,
});

const hintStyles = css({
  color: "muted",
  fontSize: "xs",
  fontWeight: "normal",
});

// Seen with the pointer over the preset, or with the keyboard on it.
const removeStyles = css({
  color: "muted",
  insetBlockStart: 2,
  insetInlineEnd: 1.5,
  "li:is(:hover, :focus-within) > &": { opacity: 1 },
  opacity: 0,
  position: "absolute",
  transition: "opacity {durations.fast} {easings.out}",
});
