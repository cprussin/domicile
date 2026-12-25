import { describe, expect, it } from "bun:test";

import { TypedAddress, TypedAddressKind, typedAddress } from "./typed-address";

describe("typedAddress", () => {
  describe("a site", () => {
    it("takes an address that names its own scheme at its word", () => {
      expect(typedAddress("https://wayland.freedesktop.org")).toStrictEqual(
        TypedAddress.Site("https://wayland.freedesktop.org"),
      );
    });

    it("takes a scheme that carries no authority too", () => {
      // No `//` follows the colon, so the named list of bare schemes decides.
      // A bare `note:` is a search.
      expect(typedAddress("about:blank")).toStrictEqual(
        TypedAddress.Site("about:blank"),
      );
      expect(typedAddress("domicile://shell/")).toStrictEqual(
        TypedAddress.Site("domicile://shell/"),
      );
    });

    it("loads a bare host over https", () => {
      // No scheme typed; https, not http, to avoid the insecure guess.
      expect(typedAddress("news.ycombinator.com")).toStrictEqual(
        TypedAddress.Site("https://news.ycombinator.com"),
      );
    });

    it("loads a host with a path on it", () => {
      expect(typedAddress("github.com/cprussin/domicile")).toStrictEqual(
        TypedAddress.Site("https://github.com/cprussin/domicile"),
      );
    });

    it("loads a host under any TLD that exists", () => {
      expect(typedAddress("claude.ai/code")).toStrictEqual(
        TypedAddress.Site("https://claude.ai/code"),
      );
    });

    it("loads a host with an underscore in a label", () => {
      expect(typedAddress("my_site.example.com")).toStrictEqual(
        TypedAddress.Site("https://my_site.example.com"),
      );
    });

    it.each([
      ["vowel signs in Hindi", "हिन्दी.com"],
      ["vowel signs in Thai", "ไทยดี.com"],
      ["an accent typed as its own character", "cafe\u0301.com"],
      ["a joiner in Sinhala", "ශ්\u200Dරී.com"],
      ["a non-joiner in Persian", "نامه\u200Cای.com"],
    ])("loads a host with %s", (_, host) => {
      expect(typedAddress(host)).toStrictEqual(
        TypedAddress.Site(`https://${host}`),
      );
    });

    // What answers there is a router or a server in development, which seldom
    // has a certificate. Chrome does the same.
    it.each([
      "localhost:5173",
      "192.168.1.1",
      "127.0.0.1:3000/status",
      "[::1]:3000",
      "LOCALHOST:3000",
      "app.localhost:3000",
      "homeassistant.local:8123",
      "wiki.corp.internal/start",
      "router.home.arpa",
      "shop.test",
    ])("loads %s over http", (address) => {
      expect(typedAddress(address)).toStrictEqual(
        TypedAddress.Site(`http://${address}`),
      );
    });

    it("loads a host whose TLD is in punycode", () => {
      expect(typedAddress("xn--80ak6aa92e.xn--p1ai")).toStrictEqual(
        TypedAddress.Site("https://xn--80ak6aa92e.xn--p1ai"),
      );
    });
  });

  describe("a search", () => {
    it("searches for words", () => {
      expect(typedAddress("how tall is a giraffe")).toStrictEqual(
        TypedAddress.Search(
          "how tall is a giraffe",
          "https://google.com/search?q=how%20tall%20is%20a%20giraffe",
        ),
      );
    });

    it("searches rather than loading when a dot is inside a sentence", () => {
      // The TLD list tells a sentence from a host: `end.Then` is not a TLD.
      expect(typedAddress("the sentence ends. Then another")).toStrictEqual(
        TypedAddress.Search(
          "the sentence ends. Then another",
          "https://google.com/search?q=the%20sentence%20ends.%20Then%20another",
        ),
      );
    });

    it("searches for a line with an `@` in it rather than loading the host after it", () => {
      // A URL reads text before `@` as a login, so loading `@prussin.net` or
      // `connor@prussin.net` would open prussin.net and drop the `@`.
      expect(typedAddress("@prussin.net")).toStrictEqual(
        TypedAddress.Search(
          "@prussin.net",
          "https://google.com/search?q=%40prussin.net",
        ),
      );
      expect(typedAddress("connor@prussin.net")).toStrictEqual(
        TypedAddress.Search(
          "connor@prussin.net",
          "https://google.com/search?q=connor%40prussin.net",
        ),
      );
    });

    it("searches for words after a host and a colon", () => {
      expect(typedAddress("github.com: clone over ssh")?.kind).toBe(
        TypedAddressKind.Search,
      );
    });

    it("searches for numbers that are not an IP address", () => {
      for (const words of [
        "1.2.3",
        "300.1.1.1",
        "1.2.3.4.5",
        "[1, 2]",
        "[a]",
      ]) {
        expect(typedAddress(words)?.kind).toBe(TypedAddressKind.Search);
      }
    });

    it("searches for words that end in a name of this network", () => {
      for (const words of ["open nas.local", "me@nas.local", ".local"]) {
        expect(typedAddress(words)?.kind).toBe(TypedAddressKind.Search);
      }
    });

    it("searches for words that end in a host", () => {
      expect(typedAddress("what is example.com")).toStrictEqual(
        TypedAddress.Search(
          "what is example.com",
          "https://google.com/search?q=what%20is%20example.com",
        ),
      );
    });

    it("sends a tagged query to the engine the tag names", () => {
      expect(typedAddress("!wiki mesa")).toStrictEqual(
        TypedAddress.Search(
          "!wiki mesa",
          "https://en.wikipedia.org/wiki/Special:Search?search=mesa",
        ),
      );
    });
  });

  it("answers nothing for a query with nothing in it", () => {
    // Enter on an empty box does nothing; any answer would be worse.
    expect(typedAddress("   ")).toBeUndefined();
  });
});
