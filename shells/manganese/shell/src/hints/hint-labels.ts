// The letters typed to press each link and control in hint mode.

// The keys under the fingers, then those just above, by `KeyboardEvent.code`.
const HOME_ROW = [
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyF",
  "KeyG",
  "KeyH",
  "KeyJ",
  "KeyK",
  "KeyL",
  "Semicolon",
];
const TOP_ROW = [
  "KeyQ",
  "KeyW",
  "KeyE",
  "KeyR",
  "KeyT",
  "KeyY",
  "KeyU",
  "KeyI",
  "KeyO",
  "KeyP",
];

/** A US keyboard's home row, for a layout that types no letters there. */
const US_HOME_ROW = [..."asdfghjkl"];

const LETTER = /^\p{Letter}$/u;

/**
 * `count` labels from the letters `layout` (a `KeyboardLayoutMap`) types on
 * the home row, and the row above it once the home row's would need a third
 * letter. No label starts another, so each is pressed by its last letter.
 */
export const labelsFor = (
  count: number,
  layout: ReadonlyMap<string, string>,
): readonly string[] => {
  const typed = lettersOn(HOME_ROW, layout);
  const home = typed.length < 2 ? US_HOME_ROW : typed;
  return grownTo(
    count,
    count > home.length ** 2 ? [...home, ...lettersOn(TOP_ROW, layout)] : home,
  );
};

const lettersOn = (
  row: readonly string[],
  layout: ReadonlyMap<string, string>,
): readonly string[] => [
  ...new Set(
    row
      .map((code) => layout.get(code)?.toLowerCase() ?? "")
      .filter((letter) => LETTER.test(letter)),
  ),
];

/**
 * Grows the shortest labels first: each step takes the oldest label out and
 * puts it back with every letter after it.
 */
const grownTo = (
  count: number,
  letters: readonly string[],
): readonly string[] => {
  const labels = [...letters];
  let grown = 0;
  while (labels.length - grown < count) {
    const label = labels[grown] ?? "";
    labels.push(...letters.map((letter) => `${label}${letter}`));
    grown += 1;
  }
  return labels.slice(grown, grown + count);
};
