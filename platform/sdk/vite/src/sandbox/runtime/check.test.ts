import { describe, expect, it } from "bun:test";

import type { Use } from "./check";
import { allows, asking, refusing } from "./check";
import { unit } from "./unit.fixture";

const NETWORK: Use = { kind: "network", name: "fetch" };
const DESKTOP: Use = { kind: "desktop", name: "files.read" };
const PAGE: Use = { kind: "page", name: "open" };

describe(allows, () => {
  it("allows a program a policy names, or any where it names `{}`", () => {
    const use = (name: string): Use => ({ kind: "programs", name });
    expect(allows(unit("a", { programs: ["pactl"] }), use("pactl"))).toBe(true);
    expect(allows(unit("a", { programs: ["pactl"] }), use("sh"))).toBe(false);
    expect(allows(unit("a", { programs: ["{}"] }), use("sh"))).toBe(true);
  });

  it("allows the desktop to the shell's own packages alone", () => {
    expect(allows(unit("a"), DESKTOP)).toBe(true);
    expect(
      allows(unit("a", { dependency: true, network: true }), DESKTOP),
    ).toBe(false);
  });

  it("allows an ungranted page power to a user's own code alone", () => {
    expect(allows(unit("a", { network: true }), PAGE)).toBe(false);
    expect(allows(unit("a", { unlimited: true }), PAGE)).toBe(true);
  });

  it("allows the network by its grant", () => {
    expect(allows(unit("a", { network: true }), NETWORK)).toBe(true);
    expect(allows(unit("a"), NETWORK)).toBe(false);
  });

  describe("an address", () => {
    const at = (endpoint: string, url: string) =>
      allows(unit("a", { endpoints: [endpoint], network: true }), {
        kind: "endpoint",
        name: new URL(url).href,
      });

    it("is one the policy names, whatever its query", () => {
      expect(at("https://a.test/x", "https://a.test/x?q#h")).toBe(true);
      expect(at("https://a.test/x", "https://a.test/x/y")).toBe(false);
      expect(at("https://a.test/x", "http://a.test/x")).toBe(false);
      expect(at("https://a.test/x", "https://a.test:8/x")).toBe(false);
      expect(at("https://a.test", "https://a.test/")).toBe(true);
    });

    it("reads a dot in the policy as one", () => {
      expect(at("https://a.test/x", "https://abtest/x")).toBe(false);
    });

    it("fills a `{}` with one label of the host, or one step of the path", () => {
      expect(at("https://{}.a.test/", "https://b.a.test/")).toBe(true);
      expect(at("https://{}.a.test/", "https://c.b.a.test/")).toBe(false);
      expect(at("https://{}.a.test/", "https://evil.test/.a.test/")).toBe(
        false,
      );
      expect(at("https://a.test/{}/x", "https://a.test/1/x")).toBe(true);
      expect(at("https://a.test/{}/x", "https://a.test/1/2/x")).toBe(false);
    });

    it("carries no name or password", () => {
      expect(at("https://a.test/x", "https://secret@a.test/x")).toBe(false);
      expect(at("https://a.test/x", "https://:secret@a.test/x")).toBe(false);
    });

    // A dependency's policy has no addresses to name.
    it("is any for a dependency with the network", () => {
      const use: Use = { kind: "endpoint", name: "https://a.test/" };
      const dependency = { dependency: true };
      expect(allows(unit("d", { ...dependency, network: true }), use)).toBe(
        true,
      );
      expect(allows(unit("d", dependency), use)).toBe(false);
    });
  });
});

describe(asking, () => {
  it("says whether each use is allowed, and reports each refused once", () => {
    const lines: string[] = [];
    const ask = asking((line) => {
      lines.push(line);
    });
    const socket = { kind: "network", name: "WebSocket" } as const;
    const answers = [NETWORK, NETWORK, socket].map((use) =>
      ask(unit("a"), use),
    );
    expect(answers).toEqual([false, false, false]);
    expect(ask(unit("a", { network: true }), NETWORK)).toBe(true);
    expect(lines).toEqual([
      "domicile-sandbox: refused: a uses network fetch",
      "domicile-sandbox: refused: a uses network WebSocket",
    ]);
  });
});

describe(refusing, () => {
  it("throws on each refused use", () => {
    const check = refusing(allows);
    for (const _time of [1, 2]) {
      expect(() => {
        check(unit("a"), NETWORK);
      }).toThrow("domicile-sandbox: refused: a uses network fetch");
    }
    check(unit("a", { network: true }), NETWORK);
  });
});
