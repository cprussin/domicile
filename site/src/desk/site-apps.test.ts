import { expect, test } from "bun:test";

import { siteApps, siteLaunch } from "./site-apps";

const CHAPTERS = [
  { slug: "compositor", title: "What is this?" },
  { slug: "lighter", title: "Lighter" },
];

const recorder = () => {
  const done: string[] = [];
  return {
    done,
    to: {
      goTo: (index: number) => done.push(`chapter ${index.toString()}`),
      open: (url: string) => done.push(`open ${url}`),
      terminal: () => done.push("terminal"),
      tryIt: () => done.push("try it"),
    },
  };
};

test("the launcher lists every chapter, then trying it, the terminal, install, docs and GitHub", () => {
  expect(siteApps(CHAPTERS).map(({ name }) => name)).toEqual([
    "What is this?",
    "Lighter",
    "Try it",
    "Terminal",
    "Install Domicile",
    "Docs",
    "GitHub",
  ]);
});

test("each one does what it says", () => {
  const { done, to } = recorder();
  for (const { command } of siteApps(CHAPTERS)) {
    expect(siteLaunch(command, CHAPTERS, to)).toBe(true);
  }

  expect(done).toEqual([
    "chapter 0",
    "chapter 1",
    "try it",
    "terminal",
    "open /docs/install",
    "open /docs",
    "open https://github.com/cprussin/domicile",
  ]);
});

test("anything else is left alone", () => {
  const { done, to } = recorder();

  expect(siteLaunch(["kitty"], CHAPTERS, to)).toBe(false);
  expect(siteLaunch(["domicile-site", "chapter", "nope"], CHAPTERS, to)).toBe(
    false,
  );
  expect(siteLaunch(["domicile-site", "tab", "nope"], CHAPTERS, to)).toBe(
    false,
  );
  expect(done).toEqual([]);
});
