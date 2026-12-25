// A question a web page asks the user, in one shape for every kind, so a shell
// draws one form for all of them. The engine asks each kind by an event of its
// own; see `usePageQuestion`.

export enum FieldKind {
  /** A line of text. */
  Text,
  /** A line of text nobody should read. */
  Secret,
  /** One of a few. */
  Choice,
  /** Yes or no. */
  Toggle,
  /** A value one of HTML's own inputs picks, such as a date or a color. */
  Picker,
}

type Named = { name: string; label: string; initial: string };

/** A {@link Field.Choice}'s option. */
export type FieldOption = { value: string; label: string };

/**
 * What the question asks for. Every value is text: a toggle's is `"yes"` or
 * `""`.
 */
export const Field = {
  Choice: (named: Named, options: readonly FieldOption[]) => ({
    ...named,
    kind: FieldKind.Choice as const,
    options,
  }),
  Picker: (
    named: Named,
    picks: {
      type: "color" | "date" | "datetime-local" | "month" | "time" | "week";
      min: string;
      max: string;
      step: string;
    },
  ) => ({ ...named, kind: FieldKind.Picker as const, ...picks }),
  Secret: (named: Named) => ({ ...named, kind: FieldKind.Secret as const }),
  Text: (named: Named) => ({ ...named, kind: FieldKind.Text as const }),
  Toggle: (named: Named) => ({ ...named, kind: FieldKind.Toggle as const }),
};

export type Field = ReturnType<(typeof Field)[keyof typeof Field]>;

/** A button besides the one that answers yes, given each field's value too. */
export type OtherAnswer = { label: string; run: (values: Values) => void };

export type Question = {
  title: string;
  /**
   * Tells it from another with its `title`, such as a sign-in to another part
   * of the same site. Left out where the title is enough.
   */
  key?: string | undefined;
  message: string;
  /** Lines to show under it, such as a file's path or a list of permissions. */
  details: readonly string[];
  fields: readonly Field[];
  /** Whether yes lets the site, an extension or a device do something. */
  grants?: boolean;
  /** The button Enter presses, given each field's value by name. */
  yes: { label: string; run: (values: Values) => void };
  /** The rest, the one that dismisses it first. */
  others: readonly OtherAnswer[];
  /** What Escape does, given each field's value. */
  dismiss: (values: Values) => void;
};

export type Values = Readonly<Record<string, string>>;

/** Each of `fields`' values before the user changes them. */
export const initialValues = (fields: readonly Field[]): Values =>
  Object.fromEntries(fields.map(({ initial, name }) => [name, initial]));
