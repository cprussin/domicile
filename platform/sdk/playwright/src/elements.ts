import { z } from "zod";
import type { Domicile } from "./domicile.ts";
import { DEFAULT_TIMEOUT, leftUntil, poll } from "./poll.ts";

export type ByRole = {
  /**
   * The element's name: part of it in any case, or a pattern. As Playwright's
   * own `getByRole`.
   */
  readonly name?: string | RegExp;
  /** Match a string `name` whole, and by case. */
  readonly exact?: boolean;
};

export type Waiting = {
  /** Milliseconds to wait for the element. 30 seconds when left out. */
  readonly timeout?: number;
};

/**
 * Elements of a native window, found again for each act, as a Playwright
 * locator's are. An act waits for exactly one.
 */
export type ElementLocator = {
  /** Clicks it by its accessibility action, so it need not be on screen. */
  readonly click: (options?: Waiting) => Promise<void>;
  /** Replaces its text. */
  readonly fill: (text: string, options?: Waiting) => Promise<void>;
  /** Gives it its window's keyboard focus. */
  readonly focus: (options?: Waiting) => Promise<void>;
  /** An editable element's text, or else its name. */
  readonly textContent: (options?: Waiting) => Promise<string>;
  /** Whether it is checked, or pressed as a toggle button is. */
  readonly isChecked: (options?: Waiting) => Promise<boolean>;
  /** Resolves once there is one. */
  readonly waitFor: (options?: Waiting) => Promise<void>;
  /** How many there are now, without waiting. */
  readonly count: () => Promise<number>;
  /** The one at `index`, from 0, in the window's order. */
  readonly nth: (index: number) => ElementLocator;
};

/** The elements of window `window` with `role`, and the name `by` gives. */
export const elementsByRole = (
  domicile: Domicile,
  window: string,
  role: string,
  by: ByRole = {},
): ElementLocator =>
  locator(domicile, window, described(role, by), (elements) =>
    elements.filter(
      (element) => hasRole(element, role) && hasName(element, by),
    ),
  );

const elementSchema = z.object({
  name: z.string(),
  ref: z.string(),
  role: z.string(),
  states: z.array(z.string()),
  text: z.string().optional(),
});

type Element = z.infer<typeof elementSchema>;

const treeSchema = z.object({
  /** Whether the window has more than were listed. */
  cut: z.boolean(),
  elements: z.array(elementSchema),
  /** Why the app would not list some elements' children. */
  unlisted: z.array(z.object({ why: z.string() })),
});

const locator = (
  domicile: Domicile,
  window: string,
  description: string,
  pick: (elements: readonly Element[]) => readonly Element[],
): ElementLocator => {
  const found = async (timeout?: number) => {
    const { cut, elements, unlisted } = treeSchema.parse(
      JSON.parse(
        await domicile.run(
          ["accessibility", "--window", window, "--json"],
          timeout,
        ),
      ),
    );
    if (cut) {
      // One found might not be the only one.
      throw new Error(
        `the window has too much in it to look for ${description}`,
      );
    } else {
      return { elements: pick(elements), unlisted };
    }
  };

  const one = ({ timeout = DEFAULT_TIMEOUT }: Waiting = {}) => {
    let missed = "";
    return poll(
      async (left) => {
        try {
          const { elements, unlisted } = await found(left);
          missed = [
            miscounted(description, elements),
            ...unlisted.map(({ why }) => `part of it can't be read: ${why}`),
          ].join("; ");
          return elements.length === 1 ? elements[0] : undefined;
        } catch (error) {
          // An app that has just opened may not have its tree up yet.
          missed = String(error);
          return undefined;
        }
      },
      () => missed,
      timeout,
    );
  };

  const act = async (does: readonly string[], options?: Waiting) => {
    const deadline = Date.now() + (options?.timeout ?? DEFAULT_TIMEOUT);
    const { ref } = await one(options);
    await domicile.run(
      ["accessibility-act", "--window", window, ref, ...does],
      leftUntil(deadline),
    );
  };

  return {
    click: (options) => act(["click"], options),
    count: async () => (await found()).elements.length,
    fill: (text, options) => act(["set-text", text], options),
    focus: (options) => act(["focus"], options),
    isChecked: async (options) => {
      const { states } = await one(options);
      return states.includes("checked") || states.includes("pressed");
    },
    nth: (index) =>
      locator(domicile, window, `${description} number ${index}`, (elements) =>
        pick(elements).slice(index, index + 1),
      ),
    textContent: async (options) => {
      const { name, text } = await one(options);
      return text ?? name;
    },
    waitFor: async (options) => {
      await one(options);
    },
  };
};

const miscounted = (
  description: string,
  elements: readonly Element[],
): string =>
  elements.length === 0
    ? `no ${description} in the window`
    : `${elements.length} of ${description} in the window, not one: ${elements
        .map(({ name, role }) => `${role} ${JSON.stringify(name)}`)
        .join(", ")}`;

const described = (role: string, { name }: ByRole): string => {
  if (name === undefined) {
    return role;
  } else {
    return `${role} ${typeof name === "string" ? JSON.stringify(name) : name}`;
  }
};

/**
 * The names AT-SPI has for the ARIA roles a Playwright test uses. They vary
 * by toolkit and by at-spi2-core's version. Any other role is AT-SPI's own.
 */
const ATSPI_ROLES: Partial<Record<string, readonly string[]>> = {
  button: ["button", "push button", "toggle button"],
  checkbox: ["check box", "check menu item"],
  combobox: ["combo box"],
  dialog: ["alert", "dialog", "file chooser"],
  listitem: ["list item"],
  menuitem: ["menu item"],
  radio: ["radio button", "radio menu item"],
  searchbox: ["entry", "search box", "text"],
  slider: ["slider"],
  spinbutton: ["spin button"],
  switch: ["switch", "toggle button"],
  tab: ["page tab", "tab"],
  textbox: ["entry", "password text", "text", "text box"],
};

const hasRole = (element: Element, role: string): boolean =>
  (ATSPI_ROLES[role] ?? [role]).includes(element.role);

const hasName = (element: Element, { exact, name }: ByRole): boolean => {
  if (name === undefined) {
    return true;
  } else if (typeof name !== "string") {
    return element.name.search(name) !== -1;
  } else if (exact === true) {
    return element.name === name;
  } else {
    return element.name.toLowerCase().includes(name.toLowerCase());
  }
};
