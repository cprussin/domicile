import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PAGES } from "../docs/pages";
import DomicilePage from "./page";

const html = renderToStaticMarkup(<DomicilePage />);

test("the page tells its story in order: what it is, lighter, agents, privacy, building your own, tricks, trying it, installing, questions, docs", () => {
  const sections = [...html.matchAll(/<section[^>]* id="([^"]+)"/g)].map(
    ([, id]) => id,
  );
  expect(sections).toEqual([
    "compositor",
    "lighter",
    "agents",
    "privacy",
    "build",
    "tricks",
    "try",
    "quickstart",
    "faq",
    "docs",
  ]);
});

test("the page's one h1 says what Domicile is", () => {
  expect([...html.matchAll(/<h1[ >]/g)]).toHaveLength(1);
  expect(html).toContain(
    "Domicile is a Wayland compositor and desktop platform made from Chromium",
  );
});

test("every link on the page goes to a section or a docs page that exists", () => {
  const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id));
  const docs = new Set(PAGES.map((page) => `/docs/${page.slug}`));
  const broken = [...html.matchAll(/ href="([^"]+)"/g)]
    .map(([, href]) => href ?? "")
    .filter((href) =>
      href.startsWith("#")
        ? !ids.has(href.slice(1))
        : href.startsWith("/docs/") && !docs.has(href.split("#")[0] ?? ""),
    );
  expect(broken).toEqual([]);
});

test("the questions say the project is built with Claude", () => {
  const faq = html.slice(html.indexOf('id="faq"'), html.indexOf('id="docs"'));
  expect(faq).toContain("Was Domicile built with AI?");
  expect(faq).toContain("Claude");
});

test("the splash comes before the page, so a slow load never shows the page first", () => {
  expect(html.indexOf("Booting Domicile")).toBeGreaterThan(-1);
  expect(html.indexOf("Booting Domicile")).toBeLessThan(
    html.indexOf("<header"),
  );
});
