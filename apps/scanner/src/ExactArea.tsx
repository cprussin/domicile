import { css } from "../styled-system/css";
import { flex, grid } from "../styled-system/patterns";
import type { Box } from "./boxes";
import { typedBox } from "./boxes";
import type { Size } from "./driver";
import { Figure } from "./Figure";
import { perMillimeter } from "./measure";
import type { Units } from "./settings";

type Props = {
  /** The box measured, or `undefined` before there is one. */
  box: Box | undefined;
  glass: Size | undefined;
  units: Units;
  dpi: number;
  onChange: (box: Box) => void;
};

const SIDES = [
  { along: "width", key: "x", title: "Left" },
  { along: "height", key: "y", title: "Top" },
  { along: "width", key: "width", title: "Width" },
  { along: "height", key: "height", title: "Height" },
] as const;

/** The selected box's place and size, as numbers. */
export const ExactArea = ({ box, dpi, glass, onChange, units }: Props) => {
  if (box === undefined || glass === undefined) {
    return (
      <span className={noteStyles}>Take a preview to measure the page.</span>
    );
  } else {
    const scale = perMillimeter(units, dpi);
    const round = units === "inches" ? 100 : 1;
    return (
      <div className={sidesStyles}>
        {SIDES.map(({ along, key, title }) => (
          <div className={sideStyles} key={key}>
            {title}
            <Figure
              label={title}
              max={glass[along] * scale}
              min={0}
              onChange={(value) => {
                onChange(typedBox(box, key, value / scale, glass));
              }}
              value={Math.round(box[key] * scale * round) / round}
            />
          </div>
        ))}
      </div>
    );
  }
};

const sidesStyles = grid({ columnGap: 4, columns: 2, rowGap: 1 });

const sideStyles = flex({
  align: "center",
  color: "muted",
  fontSize: "ui",
  justify: "space-between",
});

const noteStyles = css({ color: "muted", fontSize: "ui" });
