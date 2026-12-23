import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

import { projectFiles } from "./project";

const PAGE = readFileSync(
  path.resolve(import.meta.dir, "../../../../docs/SHELL-PACKAGING.md"),
  "utf8",
);

/** The page's code blocks, without the comment some start with to name a file. */
const EXAMPLES = PAGE.split(/^```.*\n/m)
  .filter((_, index) => index % 2 === 1)
  .map((text) => text.replace(/^(?:\/\/|\/\*) [\w./-]+(?: \*\/)?\n/, ""));

/** The one line the page shows once for both languages. */
const ENTRY = /entry: "src\/index\.tsx?",/;
const SHOWN_ENTRY = `entry: "src/index.tsx", // src/index.ts in JavaScript`;

describe("projectFiles", () => {
  // The page explains these files, so the two can't differ.
  it.each([true, false])(
    "is the packaging page's project, with React: %p",
    (react) => {
      const files = Object.entries(projectFiles("my-desktop", react)).filter(
        ([name]) => name !== ".gitignore",
      );
      for (const [, text] of files) {
        expect(EXAMPLES).toContain(text.replace(ENTRY, SHOWN_ENTRY));
      }
    },
  );
});
