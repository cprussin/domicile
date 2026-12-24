import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { workspaces } from "../../../../../package.json";

const ROOT = new URL("../../../../../", import.meta.url);

/** Package `name`'s components, without their tests and stories. */
const sourcesOf = (name: string): { path: string; source: string }[] => {
  const src = new URL(`${name}/src/`, ROOT);
  return existsSync(src)
    ? readdirSync(src, { recursive: true })
        .map(String)
        .filter((path) => /(?<!\.test|\.stories)\.tsx$/.test(path))
        .map((path) => ({
          path: `${name}/src/${path}`,
          source: readFileSync(new URL(path, src), "utf8"),
        }))
    : [];
};

/** Every component's source file, outside tests and stories. */
const components = workspaces
  .flatMap((glob) => [
    ...new Bun.Glob(glob).scanSync({ cwd: ROOT.pathname, onlyFiles: false }),
  ])
  .flatMap(sourcesOf);

/**
 * Every source file that draws a `Popover`. The
 * desk is one page across every monitor, so `vh` and `vw` measure the desk,
 * not the screen a panel opens on.
 */
const drawers = components.filter(({ source }) =>
  source.includes('"@domicile-desktop/sdk-component-library/Popover"'),
);

/** What manganese draws, and the file picker, which it draws in a window. */
const drawnInPart = components.filter(({ path }) =>
  /^shells\/manganese\/|\/FilePicker\.tsx$/.test(path),
);

describe("every popover's content", () => {
  it("is found", () => {
    expect(drawers.length).toBeGreaterThan(10);
  });

  it.each(drawers)(
    "in $path sizes to its screen, not the desk",
    ({ source }) => {
      expect(source).not.toMatch(/\d(vh|vw)\b/);
    },
  );
});

describe("every part of the desk", () => {
  it("is found", () => {
    expect(drawnInPart.length).toBeGreaterThan(100);
  });

  it("is no taller than its screen or window allows, not the desk", () => {
    // A picker sized by a tall monitor hides its buttons on a short one.
    expect(
      drawnInPart
        .filter(({ source }) => /\dvh\b/.test(source))
        .map(({ path }) => path),
    ).toStrictEqual([]);
  });
});
