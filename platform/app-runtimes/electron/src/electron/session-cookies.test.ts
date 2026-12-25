import { describe, expect, it } from "bun:test";

import { cookieSession, siteCookie } from "./cookies.fixture.ts";
import type { CookieRequest } from "./session-cookies.ts";
import { cookieHeader, keepCookies } from "./session-cookies.ts";

const asked = (more: Partial<CookieRequest> = {}): CookieRequest => ({
  credentials: "include",
  from: [],
  origin: undefined,
  url: "https://app.a.test/",
  ...more,
});

/** One of each: app.a.test's own, one for a.test, and one that crosses sites. */
const COOKIES = [
  siteCookie("own", "app.a.test"),
  siteCookie("site", ".a.test", { hostOnly: false, sameSite: "strict" }),
  siteCookie("cross", "app.a.test", { sameSite: "no_restriction" }),
];

const headerOf = (more: Partial<CookieRequest>) =>
  cookieHeader(cookieSession(COOKIES), asked(more));

describe(cookieHeader, () => {
  it("carries every cookie of the app's own request", async () => {
    expect(await headerOf({})).toBe("own=1; site=1; cross=1");
  });

  it("carries only what crosses sites after a redirect from another site, as Chromium does", async () => {
    expect(await headerOf({ from: ["https://b.test/"] })).toBe("cross=1");
    // Another scheme is another site.
    expect(await headerOf({ from: ["http://app.a.test/"] })).toBe("cross=1");
  });

  it("carries the site's cookies between its hosts, and one host's only there", async () => {
    expect(await headerOf({ from: ["https://login.a.test/"] })).toBe(
      "site=1; cross=1",
    );
    expect(await headerOf({ from: ["https://app.a.test/in"] })).toBe(
      "own=1; site=1; cross=1",
    );
    // The first request says the site, however it came back.
    expect(
      await headerOf({ from: ["https://app.a.test/in", "https://b.test/"] }),
    ).toBe("own=1; site=1; cross=1");
  });

  it("holds the request's Origin to the same", async () => {
    expect(await headerOf({ origin: "https://b.test" })).toBe("cross=1");
    expect(await headerOf({ origin: "null" })).toBe("cross=1");
    expect(await headerOf({ origin: "https://app.a.test" })).toBe(
      "own=1; site=1; cross=1",
    );
  });

  it("carries none when omitted, off HTTP, or for its own origin only and elsewhere", async () => {
    const sameOrigin = {
      credentials: "same-origin",
      origin: "https://app.a.test",
    } as const;

    expect(await headerOf({ credentials: "omit" })).toBeUndefined();
    expect(await headerOf({ url: "file:///a" })).toBeUndefined();
    expect(await headerOf(sameOrigin)).toBe("own=1; site=1; cross=1");
    expect(
      await headerOf({ ...sameOrigin, origin: "https://a.test" }),
    ).toBeUndefined();
    expect(
      await headerOf({ ...sameOrigin, from: ["https://b.test/"] }),
    ).toBeUndefined();
  });
});

describe(keepCookies, () => {
  /** The cookies kept of a response to a request like `more`. */
  const keptOf = async (more: Partial<CookieRequest>) => {
    const session = cookieSession();
    await keepCookies(
      session,
      asked(more),
      new Response(null, {
        headers: [
          ["set-cookie", "a=1"],
          ["set-cookie", "b=2; SameSite=None; Secure"],
        ],
      }),
    );
    return session.kept;
  };

  it("keeps a site's cookies, and another site's only when they cross sites", async () => {
    expect(await keptOf({})).toEqual(["a", "b"]);
    expect(await keptOf({ from: ["https://login.a.test/"] })).toEqual([
      "a",
      "b",
    ]);
    expect(await keptOf({ from: ["https://b.example/"] })).toEqual(["b"]);
    expect(await keptOf({ credentials: "omit" })).toEqual([]);
  });
});
