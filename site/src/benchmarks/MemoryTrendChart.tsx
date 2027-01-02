import { css } from "../../styled-system/css";
import type { MemoryStep, MemoryTrend } from "./claims";
import { formatValue } from "./format";

/**
 * Domicile's memory against the lightest other desktop's as apps open: a bar
 * right of the line where it uses more, left of it where it uses less.
 */
export const MemoryTrendChart = ({
  trend: { rival, steps },
  preliminary,
}: {
  trend: MemoryTrend;
  /** Whether the night's numbers are preliminary, and say so. */
  preliminary: boolean;
}) => {
  const percents = steps.map(({ percent }) => percent);
  const least = Math.min(0, ...percents);
  const span = Math.max(0, ...percents) - least;
  const label = `Domicile's memory next to ${rival}'s, as you open apps`;
  return (
    <figure aria-label={label} className={figureStyles}>
      <figcaption className={captionStyles}>
        {label}
        {preliminary ? " (preliminary)" : ""}
      </figcaption>
      <ul className={listStyles}>
        {steps.map((step) => (
          <li className={rowStyles} key={step.label}>
            <span>{step.label}</span>
            <span className={percentStyles}>{difference(step.percent)}</span>
            <span aria-hidden className={trackStyles}>
              <span
                className={barStyles}
                data-saves={step.percent < 0}
                style={{
                  inlineSize: `${(Math.abs(step.percent) / span) * 100}%`,
                  insetInlineStart: `${((Math.min(0, step.percent) - least) / span) * 100}%`,
                }}
              />
              <span
                className={evenStyles}
                style={{ insetInlineStart: `${(-least / span) * 100}%` }}
              />
            </span>
            <span className={amountsStyles}>{amounts(step, rival)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
};

const difference = (percent: number): string =>
  percent === 0
    ? "Even"
    : `${Math.abs(percent).toString()}% ${percent < 0 ? "less" : "more"}`;

const amounts = ({ other, own }: MemoryStep, rival: string): string =>
  `${formatValue(own, "MiB")} on Domicile, ${formatValue(other, "MiB")} on ${rival}`;

const figureStyles = css({
  backgroundColor: "card",
  borderRadius: "xl",
  borderWidth: "1px",
  display: "grid",
  gap: 5,
  margin: 0,
  padding: 5,
});
const captionStyles = css({ color: "muted", fontSize: "sm" });
const listStyles = css({
  display: "grid",
  gap: 5,
  listStyle: "none",
  padding: 0,
});
const rowStyles = css({
  alignItems: "baseline",
  columnGap: 3,
  display: "grid",
  gridTemplateColumns: "1fr auto",
  rowGap: 2,
});
const percentStyles = css({ fontWeight: "bold", textAlign: "end" });
const trackStyles = css({
  blockSize: 5,
  display: "block",
  gridColumn: "1 / -1",
  position: "relative",
});
const barStyles = css({
  "&[data-saves=true]": {
    background: "accent",
    borderEndRadius: "none",
    borderStartRadius: "sm",
    opacity: 1,
  },
  background: "muted",
  blockSize: "full",
  borderEndRadius: "sm",
  opacity: 0.5,
  position: "absolute",
});
const evenStyles = css({
  background: "foreground",
  inlineSize: "2px",
  insetBlock: -1,
  position: "absolute",
  transform: "translateX(-50%)",
});
const amountsStyles = css({
  color: "muted",
  fontSize: "sm",
  gridColumn: "1 / -1",
});
