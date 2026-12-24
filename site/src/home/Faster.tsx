import { css } from "../../styled-system/css";
import { browserClaim } from "../benchmarks/claims";
import { MeasureBars } from "../benchmarks/MeasureBars";
import type { ChapterProps } from "./Chapter";
import { Callout, Chapter } from "./Chapter";

/** Why one engine beats a browser inside a compositor. */
export const Faster = ({ night, heading }: ChapterProps) => {
  const claim = browserClaim(night.measures.browserLaunch);
  return (
    <Chapter
      heading={heading}
      id="faster"
      lede="Everywhere else, a web page is composited twice: the browser puts it in a window, then the compositor puts that window on the screen. On Domicile the compositor is the browser, so it happens once. No second pass, no hand-off, nobody waiting on anybody."
      title="Faster than what you think is fast."
    >
      <div className={diagramStyles}>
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
      {claim === undefined ? undefined : (
        <Callout preliminary={night.preliminary}>{claim}</Callout>
      )}
      <MeasureBars
        measure={night.measures.browserLaunch}
        preliminary={night.preliminary}
      />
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

const diagramStyles = css({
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
