import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

import { parse } from "postcss";

import manifest from "../package.json";
import { STYLED, STYLED_ROOT } from "./styled-root";

const PACKAGE = path.resolve(import.meta.dir, "..");

/** Whether a rule reaches a page no library component has marked. */
const reachesAnyPage = (selector: string): boolean =>
  // Attributes only the library sets, and names of custom properties.
  !["[data-", ":where(:root, :host)"].some((key) => selector.includes(key));

/** The exported modules that render, each a shell's way in to the styles. */
const COMPONENTS = Object.values(manifest.exports).filter((target) =>
  target.endsWith(".tsx"),
);

/** Each base-ui portal in the library's source, with its opening tag. */
const PORTALS = [
  ...new Bun.Glob("src/**/*.tsx").scanSync({ cwd: PACKAGE }),
].flatMap((file) =>
  [
    ...readFileSync(path.join(PACKAGE, file), "utf8").matchAll(
      /<Base\w+\.Portal[^>]*>/g,
    ),
  ].map(([tag]) => [file, tag] as const),
);

// A shell with no Panda step gets the rules only from the prebuilt sheet, so
// every component loads it, whichever one the shell imports first.
describe("the prebuilt stylesheet", () => {
  it.each(COMPONENTS)("is loaded by %s", (target) => {
    const file = path.join(PACKAGE, target);
    const sheet = path.relative(
      path.dirname(file),
      path.join(PACKAGE, "src", "stylesheet"),
    );
    expect(readFileSync(file, "utf8")).toContain(`import "${sheet}";`);
  });

  // A shell that mounts one dialog keeps its own page's look.
  it("resets and colors only what is marked as styled", () => {
    const loose: string[] = [];
    const sheet = readFileSync(
      path.join(PACKAGE, "styled-system", "styles.css"),
      "utf8",
    );
    let marked = 0;
    // The sheet's own layers: a recipe has a `base` inside its own.
    parse(sheet).each((layer) => {
      if (layer.type === "atrule" && ["base", "reset"].includes(layer.params)) {
        layer.walkRules((rule) => {
          marked += rule.selector.includes(STYLED) ? 1 : 0;
          loose.push(
            ...rule.selectors.filter(
              (selector) =>
                selector !== ":root" &&
                !/^\d+%$/.test(selector) &&
                reachesAnyPage(selector),
            ),
          );
        });
      }
    });
    expect(marked).toBeGreaterThan(0);
    expect(loose).toEqual([]);
  });

  // Each is drawn outside its parent, so it is the root of its own styles.
  it.each(PORTALS)("reaches the popups of %s", (_file, tag) => {
    expect(tag).toContain("{...STYLED_ROOT}");
    expect(STYLED_ROOT).toEqual({ [STYLED]: "" });
  });
});
