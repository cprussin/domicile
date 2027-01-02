import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";

import { REPO_ROOT } from "../docs/pages";
import { TRY, TrySteps } from "./TrySteps";

test("offers the install guide's own tabs, command and caveats", () => {
  const guide = readFileSync(join(REPO_ROOT, "docs/use/INSTALL.md"), "utf8");
  render(<TrySteps />);

  expect(
    screen.getAllByRole("listitem").map(({ textContent }) => textContent),
  ).toEqual(
    [...guide.matchAll(/<!-- tab: (.+) -->/g)].map(([, label]) => label ?? ""),
  );
  const first = guide.slice(guide.indexOf("## Try it first"));
  expect(first).toContain(TRY);
  expect(first).toContain("AppArmor");
});
