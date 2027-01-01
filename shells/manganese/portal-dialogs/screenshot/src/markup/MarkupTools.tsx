import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { ColorPickerButton } from "@domicile-desktop/sdk-component-library/ColorPickerButton";
import { ToggleGroup } from "@domicile-desktop/sdk-component-library/ToggleGroup";
import { Tooltip } from "@domicile-desktop/sdk-component-library/Tooltip";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowUpRight";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/ssr/ArrowUUpLeft";
import { ArrowUUpRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowUUpRight";
import { CircleIcon } from "@phosphor-icons/react/dist/ssr/Circle";
import { CursorIcon } from "@phosphor-icons/react/dist/ssr/Cursor";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/ssr/EyeSlash";
import { HighlighterIcon } from "@phosphor-icons/react/dist/ssr/Highlighter";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/ssr/PencilSimple";
import { RectangleIcon } from "@phosphor-icons/react/dist/ssr/Rectangle";
import { TextTIcon } from "@phosphor-icons/react/dist/ssr/TextT";
import { css } from "../../styled-system/css";
import { Tool } from "./marks";
import type { Markup } from "./useMarkup";
import { COLORS } from "./useMarkup";

const TOOLS = [
  // No tool: a drag picks what to save.
  { icon: <CursorIcon />, label: "Select", value: undefined },
  { icon: <PencilSimpleIcon />, label: "Pen", value: Tool.Pen },
  { icon: <HighlighterIcon />, label: "Highlight", value: Tool.Highlight },
  { icon: <ArrowUpRightIcon />, label: "Arrow", value: Tool.Arrow },
  { icon: <RectangleIcon />, label: "Box", value: Tool.Box },
  { icon: <CircleIcon />, label: "Circle", value: Tool.Circle },
  { icon: <TextTIcon />, label: "Text", value: Tool.Text },
  { icon: <EyeSlashIcon />, label: "Hide", value: Tool.Hide },
] as const;

const SWATCHES = COLORS.map(({ label, swatch }) => ({
  label,
  swatch,
  value: swatch,
}));

/**
 * The tools a screenshot is picked and marked up with: what a drag does, the
 * color it draws in, and undo and redo.
 */
export const MarkupTools = ({
  color,
  marking,
  redo,
  setColor,
  setTool,
  tool,
  undo,
}: Markup) => (
  <div className={toolsStyles}>
    <div className={groupStyles}>
      <ToggleGroup<Tool | undefined>
        label="Tool"
        onValueChange={setTool}
        options={TOOLS}
        value={tool}
      />
      <span className={dividerStyles} />
      <ToggleGroup
        label="Color"
        onValueChange={(picked) => {
          // Pressing the color picked again keeps it: there is always one.
          if (picked !== undefined) {
            setColor(picked);
          }
        }}
        options={SWATCHES}
        value={color}
      />
      <ColorPickerButton
        label="Custom color"
        onPick={setColor}
        picked={SWATCHES.every(({ value }) => value !== color)}
        value={color}
      />
    </div>
    <div className={groupStyles}>
      <Tooltip
        content="Undo"
        trigger={
          <Button
            disabled={marking.marks.length === 0}
            label="Undo"
            onClick={undo}
            size="sm"
            variant="ghost"
          >
            <ArrowUUpLeftIcon />
          </Button>
        }
      />
      <Tooltip
        content="Redo"
        trigger={
          <Button
            disabled={marking.undone.length === 0}
            label="Redo"
            onClick={redo}
            size="sm"
            variant="ghost"
          >
            <ArrowUUpRightIcon />
          </Button>
        }
      />
    </div>
  </div>
);

// Undo and redo are at the far end of the room it has.
const toolsStyles = css({
  alignItems: "center",
  display: "flex",
  flexWrap: "wrap",
  gap: 4,
  inlineSize: "full",
  justifyContent: "space-between",
});

const groupStyles = css({
  alignItems: "center",
  display: "flex",
  flexWrap: "wrap",
  gap: 1,
});

const dividerStyles = css({
  alignSelf: "stretch",
  backgroundColor: "border",
  inlineSize: "1px",
  marginBlock: 1,
  marginInline: 1,
});
