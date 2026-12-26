import { css } from "../../../styled-system/css";
import { MeasureChart } from "../../benchmarks/MeasureChart";
import { groupsOf, NIGHT_TABLES } from "../../benchmarks/night-tables";
import { DomicilePage } from "../../page/DomicilePage";
import { shared } from "../../page/shared";

export const metadata = shared({
  description:
    "Every measure from a benchmark night: Domicile against GNOME, Hyprland, Plasma and Sway, doing the same work.",
  path: "/benchmarks",
  title: "Domicile benchmarks",
});

/** domicile-desktop.com/benchmarks: every measure of the latest night. */
const BenchmarksPage = () => {
  const night = NIGHT_TABLES;
  const groups = groupsOf(night.tables);
  return (
    <DomicilePage>
      <main>
        <div className={heroStyles}>
          <div className={claimStyles}>
            <h1 className={headlineStyles}>{night.headline}</h1>
            <dl className={highlightsStyles}>
              {night.highlights.map(({ text, value }) => (
                <div key={value}>
                  <dt className={bigStyles}>{value}</dt>
                  <dd className={smallStyles}>{text}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className={aboutStyles}>
            <p>
              Benchmark night, {night.date}: {night.runs} runs of each desktop
              and workload, {night.boots.passed} of {night.boots.of} boots
              passed (release {night.release}). Measured: {night.measured}.
            </p>
            <p>
              Each row is one desktop. The dot is the median run, the bar spans
              the lowest to the highest run. ≠ means the cell differs from
              Domicile's beyond chance and noise; ≈ means it doesn't.
            </p>
            {night.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
            <p className={keyStyles}>
              <span>
                <i className={keyDotStyles} /> Domicile
              </span>
              <span>
                <i className={othersDotStyles} /> Others
              </span>
            </p>
          </div>
        </div>
        <div className={mainStyles}>
          <nav aria-label="Measures" className={navStyles}>
            {groups.map(({ id, title }) => (
              <a className={pillStyles} href={`#${id}`} key={id}>
                {title}
              </a>
            ))}
          </nav>
          {groups.map(({ id, tables, title }) => (
            <section className={sectionStyles} id={id} key={id}>
              <h2 className={sectionTitleStyles}>{title}</h2>
              {tables.map((table) => (
                <MeasureChart key={table.title} table={table} />
              ))}
            </section>
          ))}
          <p className={footStyles}>
            Every table from the night's summary that has a median and range per
            desktop. The rest (harness cost, the host's other load, memory
            growth, the biggest programs and threads) are in the full summary.
          </p>
        </div>
      </main>
    </DomicilePage>
  );
};

export default BenchmarksPage;

const heroStyles = css({
  display: "grid",
  gridTemplateColumns: { base: "1fr", md: "minmax(0, 1fr) minmax(0, 1fr)" },
});
const claimStyles = css({
  backgroundColor: "accent",
  color: "background",
  paddingBlock: 10,
  paddingInline: 6,
});
const headlineStyles = css({
  fontFamily: "display",
  fontSize: { base: "3xl", md: "5xl" },
  fontWeight: "bold",
  lineHeight: "tight",
});
const highlightsStyles = css({
  display: "grid",
  gap: 5,
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  marginBlockStart: 6,
});
const bigStyles = css({
  fontFamily: "display",
  fontSize: { base: "3xl", md: "4xl" },
  fontWeight: "bold",
  lineHeight: "none",
});
const aboutStyles = css({
  "& p": { color: "muted", marginBlockEnd: 3 },
  paddingBlock: 10,
  paddingInline: 6,
});
const keyStyles = css({
  display: "flex",
  flexWrap: "wrap",
  fontSize: "sm",
  gap: 4,
});
const keyDotRaw = {
  blockSize: 2.5,
  borderRadius: "full",
  display: "inline-block",
  inlineSize: 2.5,
  marginInlineEnd: 1.5,
} as const;
const keyDotStyles = css({ backgroundColor: "accent" }, keyDotRaw);
const othersDotStyles = css({ backgroundColor: "muted" }, keyDotRaw);
const smallStyles = css({ fontSize: "sm" });
const mainStyles = css({
  marginInline: "auto",
  maxInlineSize: "7xl",
  paddingBlock: 4,
  paddingInline: 4,
});
const navStyles = css({
  borderBlockEndWidth: "1px",
  display: "flex",
  gap: 2,
  overflowX: "auto",
  paddingBlock: 3,
});
const pillStyles = css({
  alignItems: "center",
  borderRadius: "full",
  borderWidth: "1px",
  display: "flex",
  flex: "none",
  fontSize: "sm",
  minBlockSize: 11,
  paddingInline: 3.5,
});
const sectionStyles = css({
  borderBlockEndWidth: "1px",
  paddingBlock: 7,
  scrollMarginBlockStart: 20,
});
const sectionTitleStyles = css({
  fontFamily: "display",
  fontSize: { base: "2xl", md: "4xl" },
  fontWeight: "bold",
  lineHeight: "tight",
});
const footStyles = css({ color: "muted", fontSize: "sm", paddingBlock: 6 });
