/** Rem size of one spacing step, so step 4 is `1rem`. */
const SPACING_STEP_REM = 0.25;

/**
 * The scale has every quarter step up to this one. The bound is high because
 * numeric size props use the scale, and a missing step silently emits no
 * style.
 */
export const MAX_SPACING_STEP = 1000;

/** The scale's steps per whole step. */
export const SPACING_STEPS_PER_UNIT = 4;

/**
 * Converts a spacing step to a rem string, for values known only at runtime
 * such as a control's `width` prop. The preset's tokens take their values from it
 * too.
 */
export const spacing = (steps: number): string =>
  `${steps * SPACING_STEP_REM}rem`;

/** A step's token: its value, and the `var(…)` that reads it. */
export type SpacingToken = {
  readonly value: string;
  readonly variable: string;
};

/**
 * The token at `path`, such as `spacing.-2.5`, if it is a step of the scale.
 * The generated tokens module works steps out with this rather than carry a
 * table of them; see `spacing-tokens.ts`.
 *
 * @param toHash - The generated `helpers`' hash, which names the properties.
 */
export const spacingToken = (
  path: string,
  toHash: (name: string) => string,
): SpacingToken | undefined => {
  const { category, sign, step } =
    /^(?<category>sizes|spacing)\.(?<sign>-?)(?<step>[\d.]+)$/u.exec(path)
      ?.groups ?? {};
  if (category === undefined || step === undefined || !isStep(step)) {
    return undefined;
  } else {
    const variable = `var(--${toHash(`${category}-${step}`)})`;
    if (sign === "") {
      return { value: spacing(Number(step)), variable };
    } else {
      // Panda negates `spacing` only, and has no negative zero.
      return category === "spacing" && step !== "0"
        ? { value: `calc(${variable} * -1)`, variable }
        : undefined;
    }
  }
};

/** Whether `step` is a step of the scale, written as its token's name is. */
const isStep = (step: string): boolean => {
  const steps = Number(step);
  return (
    steps.toString() === step &&
    steps <= MAX_SPACING_STEP &&
    Number.isInteger(steps * SPACING_STEPS_PER_UNIT)
  );
};
