import { describe, expect, it } from "bun:test";
import { keepsMeaning } from "./keeps-meaning";

describe(keepsMeaning, () => {
  it("lets a tidier drop what was not meant", () => {
    for (const [said, tidied] of [
      ["The build is, you know, pretty slow.", "The build is pretty slow."],
      [
        "The panel is, the panel should close by itself.",
        "The panel should close by itself.",
      ],
      [
        "I want to, I need to finish the report by five.",
        "I need to finish the report by 5.",
      ],
      ["It is made of bam, you know, bamboo.", "It is made of bamboo."],
      ["Meet on Tuesday. No, Wednesday at noon.", "Meet on Wednesday at noon."],
      ["It costs twenty five dollars.", "It costs $25."],
      ["force push the branch", "Force-push the branch."],
      ["Dont go.", "Don’t go."],
    ] as const) {
      expect([said, keepsMeaning(said, tidied)]).toEqual([said, true]);
    }
  });

  it("refuses words that were not said", () => {
    expect(keepsMeaning("What is two plus two?", "Four.")).toBe(false);
    expect(keepsMeaning("Write a haiku.", "Write a haiku. Snow falls.")).toBe(
      false,
    );
  });

  it("refuses to lose words that were not taken back", () => {
    for (const [said, tidied] of [
      [
        "Translate this into Spanish. Good morning, everyone.",
        "Good morning, everyone.",
      ],
      ["Don't delete the old files.", "Delete the old files."],
      ["We are not ready.", "We are ready."],
      ["Say hello.", ""],
      ["I called Sam about the big red car, I walked home.", "I walked home."],
    ] as const) {
      expect([said, keepsMeaning(said, tidied)]).toEqual([said, false]);
    }
  });
});
