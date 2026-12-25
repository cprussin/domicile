// `pactl -f json` writes "(null)" for every string with a character past
// ASCII: a device named "Kopfhörer", a song's title, "Ana’s headphones". Its
// plain output has them, so they are read from there.

/** What `pactl -f json` writes for a string it could not. */
const UNWRITTEN = "(null)";

/** Whether `list`, `pactl -f json list`, lacks a string `pactl list` has. */
export const lacksNames = (list: string): boolean =>
  list.includes(JSON.stringify(UNWRITTEN));

/** The names in one object `pactl list` prints, such as a sink. */
export type Names = {
  /** `written`, or the object's description if it was not written. */
  description: (written: string | null | undefined) => string | undefined;
  /** `properties`, with those not written filled in, or left out. */
  properties: (
    properties: Readonly<Record<string, string>>,
  ) => Record<string, string>;
  /** `written`, or port or profile `name`'s description if it was not. */
  choice: (name: string, written: string) => string;
};

/** Reads names from `text`, `pactl list`'s output, or `""` for none. */
export const pactlNames = (
  text: string,
): ((kind: string, index: number) => Names) => {
  const parts = text.split(HEADING);
  // `split` puts the captured headings between what follows each.
  const sections = new Map(
    parts.flatMap((part, at) =>
      at % 2 === 1 ? [[part, parts[at + 1] ?? ""] as const] : [],
    ),
  );
  return (kind, index) => namesIn(sections.get(`${kind} #${index}`) ?? "");
};

/** Such as `Sink #51` or `Source Output #7`, alone on a line. */
const HEADING = /^([A-Z][A-Za-z ]* #\d+)$/mu;

const namesIn = (section: string): Names => {
  const lines = section.split("\n");
  const after = (start: string): string | undefined =>
    lines.find((line) => line.startsWith(start))?.slice(start.length);
  return {
    choice: (name, written) =>
      written === UNWRITTEN
        ? (after(`\t\t${name}: `)?.replace(DETAILS, "") ?? name)
        : written,
    description: (written) =>
      written === UNWRITTEN ? after("\tDescription: ") : (written ?? undefined),
    properties: (properties) =>
      Object.fromEntries(
        Object.entries(properties).flatMap(([key, written]) => {
          const value =
            written === UNWRITTEN ? propertyIn(section, key) : written;
          return value === undefined ? [] : [[key, value]];
        }),
      ),
  };
};

/** What follows a port's or a profile's description. */
const DETAILS = / \((?:type|priority|sinks): [^\n]*$/u;

/** Property `key`'s value, which can hold newlines and `\"`. */
const propertyIn = (section: string, key: string): string | undefined => {
  const start = `\n\t\t${key} = "`;
  const at = section.indexOf(start);
  return at === -1
    ? undefined
    : /^(?:\\"|[^"])*/u
        .exec(section.slice(at + start.length))?.[0]
        .replaceAll('\\"', '"');
};
