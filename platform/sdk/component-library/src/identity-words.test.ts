import { describe, expect, it } from "bun:test";

import {
  continueAs,
  identityRefusal,
  identitySharing,
  identityTitle,
  signedOutOf,
} from "./identity-words";

describe("identity words", () => {
  it.each([
    ["continue", "Continue to medium.com with google.com"],
    ["sign-in", "Sign in to medium.com with google.com"],
    ["sign-up", "Sign up to medium.com with google.com"],
    ["use", "Use medium.com with google.com"],
  ] as const)("titles a step for %s", (purpose, title) => {
    expect(
      identityTitle({
        providers: [{ name: "google.com" }],
        purpose,
        site: "medium.com",
      }),
    ).toBe(title);
  });

  it("names no provider when there are several", () => {
    expect(
      identityTitle({
        providers: [{ name: "google.com" }, { name: "idp.example" }],
        purpose: "sign-in",
        site: "medium.com",
      }),
    ).toBe("Sign in to medium.com");
  });

  it("greets an account by its first name", () => {
    expect(continueAs("Ada Lovelace")).toBe("Continue as Ada");
  });

  it("says what is shared", () => {
    expect(identitySharing("google.com", ["name", "email", "picture"])).toBe(
      "To continue, google.com will share your name, email address, and profile picture with this site.",
    );
  });

  it("says why it can't sign in", () => {
    expect(signedOutOf("google.com")).toStartWith(
      "You're not signed in to google.com.",
    );
    expect(identityRefusal("google.com", "medium.com")).toEqual({
      message:
        "google.com didn't let medium.com sign you in. Try again later, or use the site's own sign-in.",
      title: "Can't sign in with google.com",
    });
  });
});
