import { css } from "../../styled-system/css";
import type { Row, Table } from "./night-tables";
import { DESKTOP_NAMES, DESKTOPS, workloadsOf } from "./night-tables";

/** A number as the page writes it, with thousands separated. */
const written = (value: number): string =>
  value >= 1000 ? value.toLocaleString("en-US") : String(value);

/**
 * One measure: a panel per workload, a row per desktop. The dot is the median
 * run, the bar spans the lowest to the highest. All panels share one scale.
 */
export const MeasureChart = ({ table }: { table: Table }) => {
  const low = Math.min(0, ...table.rows.map(({ min }) => min));
  const high = Math.max(...table.rows.map(({ max }) => max)) || 1;
  const at = (value: number) => ((value - low) / (high - low)) * 100;
  return (
    <figure className={chartStyles}>
      <figcaption>
        <h3 className={titleStyles}>{table.title}</h3>
        {table.note === "" ? undefined : (
          <p className={noteStyles}>{noteParts(table.note)}</p>
        )}
      </figcaption>
      <div className={panelsStyles}>
        {workloadsOf(table).map((workload) => (
          <div key={workload}>
            <p className={workloadStyles}>{workload}</p>
            {DESKTOPS.map((desktop) => {
              const row = table.rows.find(
                (each) =>
                  each.desktop === desktop && each.workload === workload,
              );
              return row === undefined ? undefined : (
                <MeasureRow at={at} key={desktop} row={row} />
              );
            })}
          </div>
        ))}
      </div>
    </figure>
  );
};

const MeasureRow = ({
  at,
  row: { desktop, mark, max, median, min, unit, workload },
}: {
  at: (value: number) => number;
  row: Row;
}) => (
  <div
    className={rowStyles}
    data-domicile={desktop === "domicile"}
    title={`${DESKTOP_NAMES[desktop]}, ${workload}: median ${written(median)} ${unit}, runs ${written(min)}–${written(max)}`}
  >
    <span>{DESKTOP_NAMES[desktop]}</span>
    <span aria-hidden="true" className={trackStyles}>
      <span
        className={rangeStyles}
        data-range=""
        style={{
          inlineSize: `max(2px, ${(at(max) - at(min)).toFixed(2)}%)`,
          insetInlineStart: `${at(min).toFixed(2)}%`,
        }}
      />
      <span
        className={dotStyles}
        data-median=""
        style={{ insetInlineStart: `${at(median).toFixed(2)}%` }}
      />
    </span>
    <span className={valueStyles}>
      {written(median)} {unit}{" "}
      <span className={hiddenStyles}>
        (runs {written(min)} to {written(max)})
      </span>
      <span className={markStyles}>{mark}</span>
    </span>
  </div>
);

const chartStyles = css({ margin: 0, marginBlockStart: 7 });
const titleStyles = css({ fontSize: "lg", fontWeight: "semibold" });
/** A note's `code` spans as code, the rest as text. */
const noteParts = (note: string) =>
  note
    .split("`")
    .map((part, index) =>
      index % 2 === 1 ? <code key={part}>{part}</code> : part,
    );

const noteStyles = css({
  color: "muted",
  fontSize: "sm",
  marginBlock: 1,
  marginBlockEnd: 3,
  maxInlineSize: "75ch",
});
const panelsStyles = css({
  columnGap: 7,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(token(sizes.64), 1fr))",
  rowGap: 4,
});
const workloadStyles = css({
  color: "muted",
  fontSize: "sm",
  marginBlockEnd: 1,
});
const rowStyles = css({
  _hover: { backgroundColor: "card" },
  "&[data-domicile=true]": {
    "& [data-median]": { backgroundColor: "accent" },
    "& [data-range]": { backgroundColor: "accent/45" },
    fontWeight: "semibold",
  },
  alignItems: "center",
  blockSize: 6.5,
  columnGap: 2,
  display: "grid",
  fontSize: "sm",
  gridTemplateColumns: "token(sizes.18) minmax(0, 1fr) token(sizes.24)",
});
const trackStyles = css({ blockSize: "100%", position: "relative" });
const rangeStyles = css({
  backgroundColor: "muted/50",
  blockSize: 1.5,
  borderRadius: "full",
  insetBlockStart: "50%",
  marginBlockStart: -0.75,
  position: "absolute",
});
const dotStyles = css({
  backgroundColor: "muted",
  blockSize: 2.5,
  borderRadius: "full",
  boxShadow: "0 0 0 2px {colors.background}",
  inlineSize: 2.5,
  insetBlockStart: "50%",
  marginBlockStart: -1.25,
  marginInlineStart: -1.25,
  position: "absolute",
});
const valueStyles = css({
  fontVariantNumeric: "tabular-nums",
  textAlign: "end",
  whiteSpace: "nowrap",
});
const markStyles = css({ color: "muted", fontWeight: "normal" });
const hiddenStyles = css({ srOnly: true });
