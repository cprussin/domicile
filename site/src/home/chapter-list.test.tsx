import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { CHAPTERS } from "./chapter-list";

test("lists the chapters in the homepage's order", () => {
  expect(CHAPTERS.map(({ slug }) => slug)).toEqual([
    "compositor",
    "lighter",
    "agents",
    "privacy",
    "build",
    "tricks",
    "try",
  ]);
});

test("a chapter in a desk window is a page of its own, with its own h1", () => {
  for (const { render } of CHAPTERS) {
    expect(renderToStaticMarkup(render("window"))).toMatch(/<h1[ >]/);
  }
});
