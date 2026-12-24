import { expect, test } from "bun:test";

import { elsewhere } from "./elsewhere";

test("a web page on another site is somewhere to send the visitor", () => {
  expect(elsewhere("https://example.com/a")?.host).toBe("example.com");
  expect(elsewhere("http://example.com")?.host).toBe("example.com");
});

test("anything but a web page is nowhere to send them", () => {
  expect(elsewhere("javascript:alert(1)")).toBeUndefined();
  expect(elsewhere("data:text/html,hi")).toBeUndefined();
  expect(elsewhere("not a url")).toBeUndefined();
  expect(elsewhere(undefined)).toBeUndefined();
});
