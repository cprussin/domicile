import { describe, expect, it } from "bun:test";
import { sentencesOf } from "./sentences";

describe(sentencesOf, () => {
  it("splits where a sentence ends", () => {
    expect(
      sentencesOf('Set it to 1.5. Is that "right?" I think so! And then'),
    ).toEqual([
      "Set it to 1.5.",
      'Is that "right?"',
      "I think so!",
      "And then",
    ]);
    expect(sentencesOf("")).toEqual([]);
  });

  it("keeps what a sentence takes back with it", () => {
    expect(
      sentencesOf("Meet on Tuesday. No, Wednesday. Scratch that. Bring cake."),
    ).toEqual(["Meet on Tuesday. No, Wednesday. Scratch that.", "Bring cake."]);
    expect(sentencesOf("No, wait. Nobody came.")).toEqual([
      "No, wait.",
      "Nobody came.",
    ]);
  });
});
