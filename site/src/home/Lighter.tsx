import { css } from "../../styled-system/css";
import { browserClaim, memoryClaim, memoryTrend } from "../benchmarks/claims";
import { MeasureBars } from "../benchmarks/MeasureBars";
import { MemoryTrendChart } from "../benchmarks/MemoryTrendChart";
import { ProofTable } from "../benchmarks/ProofTable";
import { LinkButton } from "../page/LinkButton";
import type { ChapterProps } from "./Chapter";
import { Callout, Chapter } from "./Chapter";

const METHOD =
  "https://github.com/cprussin/domicile/tree/main/tools/benchmarks#readme";

/**
 * Why one engine beats a browser inside a compositor: each page composited once.
 * Then every number, losses included.
 */
export const Lighter = ({ night, heading }: ChapterProps) => {
  const fast = browserClaim(night.measures.browserLaunch);
  const trend = memoryTrend(night);
  const light = trend?.claim ?? memoryClaim(night.measures.busyMemory);
  return (
    <Chapter
      heading={heading}
      id="lighter"
      lede="Everywhere else, a web page is composited twice, and every Electron app brings its own Chromium. On Domicile the compositor is the browser engine, so a page is composited once and your apps share the engine the desktop already runs."
      title="Lighter than what you think is light."
    >
      <div className={pairStyles}>
        <Pipeline
          label="Sway, Hyprland, GNOME, Plasma"
          steps={[
            "Page",
            "Browser composites it",
            "Compositor composites the browser",
            "Screen",
          ]}
        />
        <Pipeline
          label="Domicile"
          own
          steps={["Page", "Domicile composites it", "Screen"]}
        />
      </div>
      {light === undefined ? undefined : (
        <Callout preliminary={night.preliminary}>{light}</Callout>
      )}
      {trend === undefined ? undefined : (
        <>
          <p className={mutedStyles}>{trend.summary}</p>
          <MemoryTrendChart preliminary={night.preliminary} trend={trend} />
        </>
      )}
      <MeasureBars
        measure={night.measures.busyMemory}
        preliminary={night.preliminary}
      />
      {fast === undefined ? undefined : (
        <Callout preliminary={night.preliminary}>{fast}</Callout>
      )}
      <MeasureBars
        measure={night.measures.browserLaunch}
        preliminary={night.preliminary}
      />
      <div className={proofStyles} id="benchmarks">
        <h3 className={proofTitleStyles}>Don&apos;t take our word for it.</h3>
        <p className={mutedStyles}>
          Every desktop gets the same machine, the same apps and the same
          features turned on, then we measure. Where we lose, it&apos;s in the
          table too.
          {night.preliminary
            ? " These are preliminary: the final runs come before the release."
            : undefined}
        </p>
        <ProofTable night={night} />
        <div className={actionsStyles}>
          <LinkButton href="/benchmarks" size="lg">
            See the full results
          </LinkButton>
          <LinkButton href={METHOD} size="lg" variant="outline">
            How we measure
          </LinkButton>
        </div>
        <p className={mutedStyles}>Think we rigged it? Run it yourself.</p>
      </div>
    </Chapter>
  );
};

const Pipeline = ({
  label,
  steps,
  own = false,
}: {
  label: string;
  steps: readonly string[];
  own?: boolean;
}) => (
  <figure className={pipelineStyles} data-own={own}>
    <figcaption className={pipelineLabelStyles}>{label}</figcaption>
    <ol className={stepsStyles}>
      {steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  </figure>
);

const mutedStyles = css({ color: "muted" });
const actionsStyles = css({ display: "flex", flexWrap: "wrap", gap: 3 });
const proofStyles = css({
  display: "grid",
  gap: 4,
  minInlineSize: 0,
  scrollMarginBlockStart: 20,
});
const proofTitleStyles = css({
  fontFamily: "display",
  fontSize: { base: "2xl", md: "3xl" },
  fontWeight: "bold",
});

const pairStyles = css({
  display: "grid",
  gap: 4,
  gridTemplateColumns: { md: "1fr 1fr" },
});

const pipelineStyles = css({
  "&[data-own=true]": { borderColor: "accent" },
  alignContent: "start",
  backgroundColor: "card",
  borderRadius: "xl",
  borderWidth: "1px",
  display: "grid",
  gap: 3,
  margin: 0,
  padding: 5,
});
const pipelineLabelStyles = css({ color: "muted", fontSize: "sm" });
const stepsStyles = css({
  "& li": {
    backgroundColor: "background",
    borderRadius: "md",
    fontSize: "sm",
    paddingBlock: 2,
    paddingInline: 3,
  },
  "& li + li::before": { color: "muted", content: '"↓ "' },
  display: "grid",
  gap: 2,
  listStyle: "none",
  padding: 0,
});
