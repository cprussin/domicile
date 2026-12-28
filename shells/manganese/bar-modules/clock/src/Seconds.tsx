import { css } from "../styled-system/css";

/**
 * `value` as two digits, which change without laying the page out again.
 *
 * Each digit's cell holds all it can be, and all but the current one are
 * hidden. New text would be laid out each second, after which the engine
 * looks up again what is under a resting pointer.
 */
export const Seconds = ({ value }: { value: number }) => (
  <>
    <Digit count={6} value={Math.floor(value / 10)} />
    <Digit count={10} value={value % 10} />
  </>
);

/** `value`, from the digits below `count`. */
const Digit = ({ count, value }: { count: number; value: number }) => (
  <span className={digitStyles}>
    {Array.from({ length: count }, (_, digit) => (
      <span className={glyphStyles} data-shown={digit === value} key={digit}>
        {digit}
      </span>
    ))}
  </span>
);

const digitStyles = css({ display: "inline-grid" });

const glyphStyles = css({
  "&[data-shown=false]": { visibility: "hidden" },
  gridArea: "1 / 1",
});
