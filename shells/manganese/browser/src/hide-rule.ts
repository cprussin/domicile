// "Hide on this site": a rule of the user's own, `host##selector`, added to
// the config's `browser.block_rules` as a temporary change. The host comes
// from the address the engine reports for the view; only the selector comes
// from the page. See docs/architecture/AD-BLOCKING.md#the-config.

import type { PageElement } from "@domicile-desktop/sdk/desktop/browser";
import type {
  ConfigNamespace,
  ConfigOverride,
} from "@domicile-desktop/sdk/desktop/config";
import { overrideAt } from "@domicile-desktop/sdk/desktop/config";
import { z } from "zod";

/** Where the config keeps the user's own rules. */
const BLOCK_RULES = ["browser", "block_rules"] as const;

/** The elements that are the whole page, which a rule never hides. */
const WHOLE_PAGE: readonly string[] = ["html", "body"];

/**
 * How `domicile.browser.elementAt`'s structural path starts. It is the only
 * selector of an element with no unique id, test id, name or classes, and it
 * names a place in the page, which another page of the site fills with
 * something else.
 */
const STRUCTURAL = ":root";

/** A list of rules in the config; `null` is its default, none. */
const rulesSchema = z
  .array(z.string())
  .nullable()
  .transform((rules) => rules ?? []);

/**
 * The rule that hides `element`, read under a click, on the site at
 * `address`: its host, `##`, and the element's best selector. Throws for no
 * element, for the whole page, for an element whose best selector is only
 * its place in the page, and for an address that is not a website's, whose
 * page no rule reaches.
 */
export const hideRuleFor = (
  address: string,
  element: Pick<PageElement, "selectors" | "tag"> | undefined,
): string => {
  const url = new URL(address);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`hide on this site: ${url.protocol} is no website`);
  } else if (element === undefined) {
    throw new Error("hide on this site: no element under the click");
  } else if (WHOLE_PAGE.includes(element.tag)) {
    throw new Error(`hide on this site: <${element.tag}> is the whole page`);
  } else {
    return `${url.hostname}##${bestOf(element.selectors)}`;
  }
};

/**
 * Adds `rule` to the config's `browser.block_rules` until the desktop
 * restarts or the config file changes the list.
 *
 * Only an earlier change of the list says what the file has, so with none
 * the first change is `rule` alone, and a second lays it over the file's own
 * rules once the answer says them, as the SDK's `switchInConfig` does for a
 * profile's extensions.
 */
export const hideOnSite = async (
  config: Pick<ConfigNamespace, "overrides" | "setOverride">,
  rule: string,
): Promise<void> => {
  const before = overrideAt(await config.overrides(), BLOCK_RULES);
  if (before === undefined) {
    await overTheFile(
      config,
      await config.setOverride(BLOCK_RULES, [rule]),
      rule,
    );
  } else {
    await config.setOverride(
      BLOCK_RULES,
      withRule(rulesSchema.parse(before.value), rule),
    );
  }
};

/**
 * Takes `rule` back out of the change to the config's `browser.block_rules`,
 * for Undo right after {@link hideOnSite}. Leaves the list alone when no
 * change holds the rule any more: the desktop restarted, the config file
 * changed the list, or Settings reset the page.
 */
export const unhideOnSite = async (
  config: Pick<ConfigNamespace, "overrides" | "setOverride">,
  rule: string,
): Promise<void> => {
  const change = overrideAt(await config.overrides(), BLOCK_RULES);
  const rules = change === undefined ? [] : rulesSchema.parse(change.value);
  if (rules.includes(rule)) {
    await config.setOverride(
      BLOCK_RULES,
      rules.filter((kept) => kept !== rule),
    );
  }
};

/**
 * Lays `rule` over the file's own rules, which `answered`, the answer to a
 * change of the list to `rule` alone, says. No change in it means the file
 * lists `rule` alone, and a file that lists none has the list already.
 */
const overTheFile = async (
  config: Pick<ConfigNamespace, "setOverride">,
  answered: readonly ConfigOverride[],
  rule: string,
): Promise<void> => {
  const change = overrideAt(answered, BLOCK_RULES);
  const written = change === undefined ? [] : rulesSchema.parse(change.written);
  if (written.length > 0) {
    await config.setOverride(BLOCK_RULES, withRule(written, rule));
  }
};

/**
 * The first of `selectors`, the best. The engine reads at least one. Throws
 * when the best is the structural path: until the user can choose the
 * selector, a rule hides only what the page names.
 */
const bestOf = (selectors: readonly string[]): string => {
  const [best] = selectors;
  if (best === undefined) {
    throw new Error("hide on this site: the element has no selector");
  } else if (best.startsWith(STRUCTURAL)) {
    throw new Error(
      `hide on this site: the element is named only by its place, ${best}`,
    );
  } else {
    return best;
  }
};

const withRule = (
  rules: readonly string[],
  rule: string,
): readonly string[] => (rules.includes(rule) ? rules : [...rules, rule]);
