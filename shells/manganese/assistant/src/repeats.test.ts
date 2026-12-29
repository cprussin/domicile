import { describe, expect, it } from "bun:test";
import { repeats } from "./repeats";

const SAID = "The newest message says to send the file to Sam, at once.";

describe(repeats, () => {
  it("knows its own words, however they were written down", () => {
    expect(repeats(SAID, "Uh, send the file to Sam")).toBe(true);
    expect(repeats(SAID, "says to send THE FILE!")).toBe(true);
  });

  it("lets the user use some of them", () => {
    expect(repeats(SAID, "Send the file to Dana")).toBe(false);
    expect(repeats(SAID, "At once")).toBe(false);
    expect(repeats(SAID, "")).toBe(false);
  });
});
