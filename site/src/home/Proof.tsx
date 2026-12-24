import { css } from "../../styled-system/css";
import { ProofTable } from "../benchmarks/ProofTable";
import type { ChapterProps } from "./Chapter";
import { Chapter } from "./Chapter";

const METHOD =
  "https://github.com/cprussin/domicile/tree/main/tools/benchmarks#readme";

/** Every number, losses included. */
export const Proof = ({ night, heading }: ChapterProps) => (
  <Chapter
    heading={heading}
    id="proof"
    lede={
      night.preliminary
        ? "Every desktop gets the same machine, the same apps and the same features turned on, then we measure. Where we lose, it's in the table too. These are preliminary: the final runs come before the release."
        : "Every desktop gets the same machine, the same apps and the same features turned on, then we measure. Where we lose, it's in the table too."
    }
    title="Measured, not vibes."
  >
    <ProofTable night={night} />
    <p className={methodStyles}>
      Think we rigged it? <a href={METHOD}>Read how it&apos;s run</a>, then run
      it yourself.
    </p>
  </Chapter>
);

const methodStyles = css({ color: "muted" });
