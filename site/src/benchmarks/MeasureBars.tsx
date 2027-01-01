import { css } from "../../styled-system/css";
import type { Measure } from "./compare";
import { DESKTOPS, formatValue } from "./format";

/** One measure as a bar per desktop, its median run's length. */
export const MeasureBars = ({
  measure,
  preliminary,
}: {
  measure: Measure;
  /** Whether the night's numbers are preliminary, and say so. */
  preliminary: boolean;
}) => {
  const longest = Math.max(
    ...Object.values(measure.values).flatMap((range) =>
      range === undefined ? [] : [range.median],
    ),
  );
  return (
    <figure aria-label={measure.label} className={figureStyles}>
      <figcaption className={captionStyles}>
        {measure.label}, lower is better{preliminary ? " (preliminary)" : ""}
      </figcaption>
      <ul className={listStyles}>
        {DESKTOPS.map(({ id, name }) => {
          const median = measure.values[id]?.median;
          return median === undefined ? undefined : (
            <li className={rowStyles} key={id}>
              <span className={nameStyles}>{name}</span>
              <span className={trackStyles}>
                <span
                  className={barStyles}
                  data-own={id === "domicile"}
                  style={{ inlineSize: `${(median / longest) * 100}%` }}
                />
              </span>
              <span className={valueStyles}>
                {formatValue(median, measure.unit)}
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
};

const figureStyles = css({ display: "grid", gap: 3, margin: 0 });
const captionStyles = css({ color: "muted", fontSize: "sm" });
const listStyles = css({
  display: "grid",
  gap: 2,
  listStyle: "none",
  padding: 0,
});
const rowStyles = css({
  alignItems: "center",
  display: "grid",
  gap: 3,
  gridTemplateColumns: "6rem 1fr 5.5rem",
});
const nameStyles = css({ fontSize: "sm" });
const trackStyles = css({ blockSize: 3, display: "block" });
const barStyles = css({
  "&[data-own=true]": { background: "accent", opacity: 1 },
  background: "muted",
  blockSize: "full",
  borderRadius: "full",
  display: "block",
  opacity: 0.5,
});
const valueStyles = css({
  fontFamily: "code",
  fontSize: "sm",
  textAlign: "end",
});
