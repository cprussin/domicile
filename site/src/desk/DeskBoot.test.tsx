import { afterEach, expect, test } from "bun:test";
import { render } from "@testing-library/react";

import { DeskBoot } from "./DeskBoot";

const matchMedia = window.matchMedia;

const roomy = (matches: boolean) => {
  window.matchMedia = ((query: string) => ({
    addEventListener: () => undefined,
    matches,
    media: query,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

afterEach(() => {
  window.matchMedia = matchMedia;
  delete document.documentElement.dataset.desk;
  window.localStorage.clear();
});

test("takes the splash away at once where the desk won't boot", () => {
  roomy(false);
  render(<DeskBoot chapters={[]} />);

  expect(document.documentElement.dataset.desk).toBe("plain");
});

test("takes the splash away for a visitor who left the desk before", () => {
  roomy(true);
  window.localStorage.setItem("domicile-site:plain", "");
  render(<DeskBoot chapters={[]} />);

  expect(document.documentElement.dataset.desk).toBe("plain");
});

test("takes the splash away in a frame: no desk inside a desk", () => {
  roomy(true);
  Object.defineProperty(window, "frameElement", {
    configurable: true,
    value: document.createElement("iframe"),
  });
  try {
    render(<DeskBoot chapters={[]} />);

    expect(document.documentElement.dataset.desk).toBe("plain");
  } finally {
    // Back to happy-dom's own: none.
    Object.defineProperty(window, "frameElement", {
      configurable: true,
      value: undefined,
    });
  }
});
