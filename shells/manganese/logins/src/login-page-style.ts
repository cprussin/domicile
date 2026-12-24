/** Elements drawn with the shell's own styles, for the page to copy. */
export type StyleSamples = {
  /** A text field, whose outline has its focused color. */
  field: Element;
  /** A field's label, on the panel's background. */
  label: Element;
};

/** What the page copies of a label. */
const LABEL_PROPERTIES = [
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "row-gap",
] as const;

/** What the page copies of a field. */
const FIELD_PROPERTIES = [
  "background-color",
  "border-color",
  "border-radius",
  "border-style",
  "border-width",
  "color",
  "font-family",
  "font-size",
  "height",
  "padding-left",
  "padding-right",
] as const;

/**
 * CSS that makes the engine's login page look like part of the panel around
 * it. The page can't read the shell's tokens, so this gives it their values.
 */
export const loginPageStyle = ({ field, label }: StyleSamples): string => {
  const { backgroundColor, colorScheme, rowGap } = getComputedStyle(label);
  const { outlineColor } = getComputedStyle(field);
  return [
    `html { background-color: ${backgroundColor}; color-scheme: ${colorScheme}; }`,
    // Room for the focused field's ring.
    "body { margin: 0; padding: 2px; }",
    `form { display: grid; gap: calc(${rowGap} * 2); }`,
    `label { display: grid; ${copied(label, LABEL_PROPERTIES)} }`,
    `input { box-sizing: border-box; margin: 0; width: 100%; ${copied(field, FIELD_PROPERTIES)} }`,
    `input:focus { border-color: ${outlineColor}; outline: 1px solid ${outlineColor}; }`,
    // Kept for the panel's button and Enter to press.
    "button { bottom: 0; opacity: 0; pointer-events: none; position: fixed; right: 0; }",
  ].join("\n");
};

/** `element`'s computed `properties`, as declarations. */
const copied = (element: Element, properties: readonly string[]): string => {
  const style = getComputedStyle(element);
  return properties
    .map((property) => `${property}: ${style.getPropertyValue(property)};`)
    .join(" ");
};
