import { describe, expect, it } from "bun:test";

import type { DomicilePointedElement } from "@domicile-desktop/sdk/domicile-host";

import { pickedPlace, pickedText } from "./picked-text";

/** A pointed element, as the engine reports one. */
const element = (
  overrides: Partial<DomicilePointedElement> = {},
): DomicilePointedElement => ({
  ancestors: [],
  box: new DOMRect(964.4, 16.6, 72, 32),
  name: "Sign in",
  ref: "212",
  role: "button",
  selectors: ["header .sign-in", "a:nth-child(3)"],
  similar: "",
  tag: "a",
  ...overrides,
});

const drawn = (picked: DomicilePointedElement) => ({
  box: picked.box,
  drawn: true,
  element: picked,
});

const page = {
  address: "https://harborpost.example/",
  isPrivate: false,
  note: "",
  window: "Xy7p",
};

describe(pickedPlace, () => {
  it("drops the query and the fragment", () => {
    expect(
      pickedPlace("https://example.com/account/settings?token=abc#billing"),
    ).toBe("https://example.com/account/settings");
  });

  it("drops a user name and password", () => {
    expect(pickedPlace("https://ann:secret@example.com:8443/")).toBe(
      "https://example.com:8443/",
    );
  });

  it("keeps only the scheme of an address with no site", () => {
    expect(pickedPlace("data:text/html,<p>private</p>")).toBe("data:");
    expect(pickedPlace("blob:https://example.com/0b6c6c1e")).toBe("blob:");
  });

  it("keeps a local file's path", () => {
    expect(pickedPlace("file:///home/ann/index.html?x=1")).toBe(
      "file:///home/ann/index.html",
    );
  });
});

describe(pickedText, () => {
  it("names the page, the note and each pick in order", () => {
    expect(
      pickedText({
        ...page,
        note: " Make these match.\nThanks ",
        picks: [
          drawn(element()),
          drawn(element({ name: "", ref: "9", role: "", tag: "section" })),
        ],
      }),
    ).toBe(
      [
        "From https://harborpost.example/ (window Xy7p)",
        "",
        "Make these match.\nThanks",
        "",
        '1. button "Sign in"',
        '   ref 212, selector "header .sign-in"',
        "   72 × 32 at 964, 17",
        "2. section",
        '   ref 9, selector "header .sign-in"',
        "   72 × 32 at 964, 17",
      ].join("\n"),
    );
  });

  it("leaves out an empty note", () => {
    expect(
      pickedText({ ...page, note: "  ", picks: [drawn(element())] }),
    ).toStartWith(
      'From https://harborpost.example/ (window Xy7p)\n\n1. button "Sign in"',
    );
  });

  it("leaves out what an agent could act with in a private window", () => {
    const text = pickedText({
      ...page,
      isPrivate: true,
      picks: [drawn(element())],
    });
    expect(text).toStartWith("From https://harborpost.example/\n");
    expect(text).toContain('\n   selector "header .sign-in"\n');
    expect(text).not.toContain("212");
  });

  it("leaves out the ref and place of an element no longer drawn", () => {
    const picked = element();
    expect(
      pickedText({
        ...page,
        picks: [{ box: picked.box, drawn: false, element: picked }],
      }),
    ).toEndWith('1. button "Sign in"\n   selector "header .sign-in"');
  });

  it("leaves out the selector of an element that has none", () => {
    expect(
      pickedText({ ...page, picks: [drawn(element({ selectors: [] }))] }),
    ).toContain("\n   ref 212\n");
  });

  it("names no window the desktop has not listed", () => {
    expect(
      pickedText({ ...page, picks: [drawn(element())], window: undefined }),
    ).toStartWith("From https://harborpost.example/\n");
  });

  it("quotes a page's name on one line, and cuts a long one", () => {
    const text = pickedText({
      ...page,
      picks: [drawn(element({ name: `Say "hi"\n2. fake${"👋".repeat(200)}` }))],
    });
    expect(text).toContain('1. button "Say \\"hi\\" 2. fake👋');
    expect(text).toContain('👋…"\n');
    expect(text.length).toBeLessThan(500);
  });

  it("shows nothing of the page's that is invisible or endless", () => {
    const text = pickedText({
      ...page,
      picks: [
        drawn(
          element({
            name: "Pay\u202E\u200B now",
            role: "",
            selectors: [`#${"x".repeat(1900)}`, "#a\u200Bb", "main > a"],
            tag: "x-\u2028y",
          }),
        ),
      ],
    });
    expect(text).toContain(
      '1. x- y "Pay now"\n   ref 212, selector "main > a"\n',
    );
  });
});
