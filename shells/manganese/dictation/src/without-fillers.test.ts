import { describe, expect, it } from "bun:test";
import { withoutFillers } from "./without-fillers";

describe(withoutFillers, () => {
  it("drops the sounds between words", () => {
    for (const [said, written] of [
      ["Um, so I think, uh, we should go.", "So I think we should go."],
      ["Uh, yeah, um.", "Yeah."],
      ["It is um cold.", "It is cold."],
      ["Um.", ""],
      ["", ""],
    ] as const) {
      expect(withoutFillers(said)).toBe(written);
    }
  });

  it("says a word said twice in a row once", () => {
    expect(withoutFillers("The the door, the door is is open.")).toBe(
      "The door, the door is open.",
    );
  });

  it("leaves words that are said twice on purpose", () => {
    for (const said of [
      "I had had enough.",
      "That is very, very good.",
      "No, no, leave it.",
      "The drum and the hum of the album.",
    ]) {
      expect(withoutFillers(said)).toBe(said);
    }
  });
});
