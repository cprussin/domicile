// Reads a source map into which module each stretch of a bundle's file is.

import type { Stretches } from "./attribution";
import { NO_UNIT } from "./attribution";

const DIGITS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VALUES = new Map([...DIGITS].map((digit, value) => [digit, value]));

/**
 * The stretches of a file whose map has `mappings`: a new one wherever the
 * unit of the source changes. `units` is each source's unit, by its index.
 * Text before the first mapping is no unit's.
 */
export const stretchesOf = (
  mappings: string,
  units: readonly number[],
): Stretches => {
  const stretches: number[] = [];
  let source = 0;
  let unit = NO_UNIT;
  for (const [line, segments] of mappings.split(";").entries()) {
    let column = 0;
    for (const segment of segments === "" ? [] : segments.split(",")) {
      const [columnStep = 0, sourceStep] = fieldsOf(segment);
      column += columnStep;
      source += sourceStep ?? 0;
      // One field: text that came from no source.
      const next =
        sourceStep === undefined ? NO_UNIT : (units[source] ?? NO_UNIT);
      if (next !== unit) {
        stretches.push(line + 1, column + 1, next);
        unit = next;
      }
    }
  }
  return stretches;
};

/** A segment's fields, as base 64 VLQ writes them. */
const fieldsOf = (segment: string): readonly number[] => {
  const fields: number[] = [];
  let value = 0;
  let shift = 0;
  for (const digit of segment) {
    const bits = VALUES.get(digit);
    if (bits === undefined) {
      throw new Error(`domicile-sandbox: ${segment} is no source map segment`);
    }
    value += (bits & 31) * 2 ** shift;
    if ((bits & 32) === 0) {
      fields.push(value % 2 === 1 ? -Math.floor(value / 2) : value / 2);
      value = 0;
      shift = 0;
    } else {
      shift += 5;
    }
  }
  return fields;
};
