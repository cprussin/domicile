import { css } from "../../styled-system/css";
import { DESKTOPS, formatValue } from "./format";
import type { Night } from "./night";

const RELEASES = "https://github.com/cprussin/domicile/releases/tag";

/** Every measure of `night` on every desktop, each measure's best marked. */
export const ProofTable = ({ night }: { night: Night }) => (
  <div className={wrapStyles}>
    <table className={tableStyles}>
      <caption className={captionStyles}>
        {night.preliminary ? "Preliminary: " : ""}medians of {night.runs} runs
        on each desktop, from{" "}
        <a href={`${RELEASES}/${night.release}`}>{night.release}</a> (
        {night.date}). A dash means no valid runs.
      </caption>
      <thead>
        <tr>
          <th scope="col">Lower is better</th>
          {DESKTOPS.map(({ id, name }) => (
            <th key={id} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Object.entries(night.measures).map(([key, measure]) => {
          const best = Math.min(
            ...Object.values(measure.values).flatMap((range) =>
              range === undefined ? [] : [range.median],
            ),
          );
          return (
            <tr key={key}>
              <th scope="row">{measure.label}</th>
              {DESKTOPS.map(({ id }) => {
                const median = measure.values[id]?.median;
                return (
                  <td
                    className={cellStyles}
                    data-best={median === best}
                    key={id}
                  >
                    {median === undefined
                      ? "–"
                      : formatValue(median, measure.unit)}
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

const wrapStyles = css({ overflowX: "auto" });
const tableStyles = css({
  "& th, & td": { paddingBlock: 3, paddingInline: 3, textAlign: "start" },
  "& thead th": { color: "muted", fontSize: "sm", fontWeight: "normal" },
  "& tr": { borderBlockStartWidth: "1px", borderColor: "border" },
  borderCollapse: "collapse",
  inlineSize: "full",
  minInlineSize: "2xl",
});
const captionStyles = css({
  captionSide: "bottom",
  color: "muted",
  fontSize: "sm",
  paddingBlockStart: 3,
  textAlign: "start",
});
const cellStyles = css({
  "&[data-best=true]": { color: "accent", fontWeight: "bold" },
  fontFamily: "code",
  whiteSpace: "nowrap",
});
