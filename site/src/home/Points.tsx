import { css } from "../../styled-system/css";

/** A chapter's claims, two to a row, each with a line on what it means. */
export const Points = ({
  points,
}: {
  points: readonly { title: string; body: string }[];
}) => (
  <ul className={pointsStyles}>
    {points.map(({ body, title }) => (
      <li className={pointStyles} key={title}>
        <h3 className={titleStyles}>{title}</h3>
        <p className={bodyStyles}>{body}</p>
      </li>
    ))}
  </ul>
);

const pointsStyles = css({
  display: "grid",
  gap: 6,
  gridTemplateColumns: { md: "1fr 1fr" },
  listStyle: "none",
  padding: 0,
});
const pointStyles = css({ alignContent: "start", display: "grid", gap: 1 });
const titleStyles = css({ fontSize: "xl", fontWeight: "semibold" });
const bodyStyles = css({ color: "muted" });
