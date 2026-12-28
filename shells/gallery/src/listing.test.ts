import { describe, expect, test } from "bun:test";

import { parseListings, slugOf } from "./listing";

const harbor = {
  about: "A dock on the left and a calm view.",
  layouts: ["floating"],
  name: "Harbor",
  package: "harbor-shell",
  permissions: ["apps"],
  read: "2.4.0",
  repository: "https://github.com/harbor-desktop/harbor-shell",
};

describe("parseListings", () => {
  test("reads a listing", () => {
    expect(parseListings([harbor])).toEqual([harbor] as never);
  });

  test("reads why a shell was taken down", () => {
    const [listing] = parseListings([
      { ...harbor, takenDown: "It sent what people copied to its maker." },
    ]);
    expect(listing?.takenDown).toBe("It sent what people copied to its maker.");
  });

  test.each([
    ["a package npm can't hold", { package: "../harbor" }],
    [
      "a repository that isn't on GitHub",
      { repository: "https://a.example/b" },
    ],
    ["a permission there isn't", { permissions: ["everything"] }],
    ["a permission twice", { permissions: ["apps", "apps"] }],
    ["a layout there isn't", { layouts: ["round"] }],
    ["a preview version", { read: "2.4.0-beta.1" }],
    ["a long description", { about: "a".repeat(121) }],
    ["a line break in the name", { name: "Har\nbor" }],
    [
      "text that reads right to left over what follows",
      { name: "Har\u202ebor" },
    ],
    ["a name with no letter or number an address can hold", { name: "★" }],
    ["the name of the page about sharing one", { name: "Share" }],
    ["a field there isn't", { verified: true }],
  ])("refuses %s", (_name, change) => {
    expect(() => parseListings([{ ...harbor, ...change }])).toThrow();
  });

  test("refuses the same package twice", () => {
    expect(() => parseListings([harbor, { ...harbor, name: "Port" }])).toThrow(
      "harbor-shell is listed twice",
    );
  });

  // Names become page addresses, so two that read alike would share one.
  test.each(["HARBOR", "Harbor!", "-harbor"])(
    "refuses %s beside Harbor",
    (name) => {
      expect(() =>
        parseListings([harbor, { ...harbor, name, package: "port" }]),
      ).toThrow(`two shells are named ${name}`);
    },
  );
});

test("every shell in the gallery reads", async () => {
  const { default: shells } = await import("../shells.json");
  expect(() => parseListings(shells)).not.toThrow();
});

test("a shell's address comes from its name", () => {
  expect(["Harbor", "Night Jar 2", "Café+"].map(slugOf)).toEqual([
    "harbor",
    "night-jar-2",
    "cafe",
  ]);
});
