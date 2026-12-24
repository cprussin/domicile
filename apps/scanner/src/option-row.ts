// One row of the settings: what it is called, where it stands and the control
// that changes it.

/** Where a row stands. */
export enum Section {
  Scan,
  Look,
  Save,
  Advanced,
  /** Every option the driver reports, by its own name. */
  Driver,
}

export enum ControlKind {
  Segments,
  Pick,
  Slide,
  Switch,
  Figure,
  Text,
  Press,
  Area,
  Levels,
}

/** One of the values to choose from. */
export type Choice = { id: string; label: string };

type Chosen = {
  choices: readonly Choice[];
  /** The `id` of the value held, or `undefined` when it is none of them. */
  value: string | undefined;
  onChange: (id: string) => void;
};

type Numbered = {
  min: number;
  max: number;
  value: number;
  unit?: string | undefined;
  /** What a value typed is rounded to a multiple of. */
  step?: number | undefined;
  onChange: (value: number) => void;
};

export const Control = {
  /** The box's position and size. */
  Area: () => ({ kind: ControlKind.Area as const }),
  /** A number to type. */
  Figure: (figure: Numbered) => ({
    kind: ControlKind.Figure as const,
    ...figure,
  }),
  /** The histogram with its black, middle and white points. */
  Levels: () => ({ kind: ControlKind.Levels as const }),
  Pick: (chosen: Chosen) => ({ kind: ControlKind.Pick as const, ...chosen }),
  /** A button that does something. */
  Press: (onPress: () => void, label = "Run") => ({
    kind: ControlKind.Press as const,
    label,
    onPress,
  }),
  /** Text shown as dots. */
  Secret: (value: string, onChange: (value: string) => void) => ({
    empty: "None",
    kind: ControlKind.Text as const,
    onChange,
    secret: true,
    value,
  }),
  Segments: (chosen: Chosen) => ({
    kind: ControlKind.Segments as const,
    ...chosen,
  }),
  Slide: (slide: Numbered) => ({
    kind: ControlKind.Slide as const,
    ...slide,
  }),
  Switch: (on: boolean, onChange: (on: boolean) => void) => ({
    kind: ControlKind.Switch as const,
    on,
    onChange,
  }),
  Text: (
    value: string,
    onChange: (value: string) => void,
    /** What an empty field shows. */
    empty?: string,
  ) => ({
    empty,
    kind: ControlKind.Text as const,
    onChange,
    secret: false,
    value,
  }),
};

export type Control = ReturnType<(typeof Control)[keyof typeof Control]>;

export type OptionRow = {
  id: string;
  title: string;
  hint?: string | undefined;
  /** What else a search finds it by, such as SANE's and XSane's names. */
  words?: string | undefined;
  section: Section;
  /** The fold it is in, or `undefined` for one in the open. */
  fold?: string | undefined;
  /** Whether the scanner's other settings keep it from changing. */
  disabled?: boolean | undefined;
  /** Lets the scanner choose, for an option that can. */
  onAutomatic?: (() => void) | undefined;
  control: Control;
};

/** The rows whose name, words or place hold every word of `query`. */
export const matching = (
  rows: readonly OptionRow[],
  query: string,
): OptionRow[] => {
  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  return rows.filter(({ fold = "", hint = "", title, words: more = "" }) => {
    const text = `${title} ${hint} ${more} ${fold}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
};
