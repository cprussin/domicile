import { css } from "../../styled-system/css";
import { ProofTable } from "../benchmarks/ProofTable";
import { CodeBlock } from "../code/CodeBlock";
import type { ChapterProps } from "./Chapter";
import { Chapter } from "./Chapter";

const METHOD =
  "https://github.com/cprussin/domicile/tree/main/tools/benchmarks#readme";

const TRY = "nix run github:cprussin/domicile/release#manganese";

/** Every number, losses included; then how to see for yourself. */
export const Try = ({ night, heading }: ChapterProps) => (
  <Chapter
    heading={heading}
    id="try"
    lede={
      night.preliminary
        ? "Every desktop gets the same machine, the same apps and the same features turned on, then we measure. Where we lose, it's in the table too. These are preliminary: the final runs come before the release."
        : "Every desktop gets the same machine, the same apps and the same features turned on, then we measure. Where we lose, it's in the table too."
    }
    title="Don't take our word for it."
  >
    <ProofTable night={night} />
    <p className={mutedStyles}>
      Think we rigged it? <a href={METHOD}>Read how it&apos;s run</a>, then run
      it yourself.
    </p>
    <div className={tryStyles}>
      <h3 className={tryTitleStyles}>Try it tonight</h3>
      <p className={mutedStyles}>
        Manganese in a window on the desktop you have now. Nothing to install
        but <a href="https://nixos.org/download">Nix</a>.
      </p>
      <CodeBlock code={TRY} copy language="bash" />
      <p>
        <a href="/docs/install">Every way to install</a>
      </p>
    </div>
  </Chapter>
);

const mutedStyles = css({ color: "muted" });
const tryStyles = css({
  backgroundColor: "card",
  borderRadius: "xl",
  borderWidth: "1px",
  display: "grid",
  gap: 3,
  padding: 6,
});
const tryTitleStyles = css({
  fontFamily: "display",
  fontSize: "2xl",
  fontWeight: "bold",
});
