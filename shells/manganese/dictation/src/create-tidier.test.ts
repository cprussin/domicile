import { describe, expect, it } from "bun:test";
import { createTidier } from "./create-tidier";
import type { Tidied } from "./programs";

/** A tidier over a program the test plays, whose patience it ends. */
const played = () => {
  const did: string[] = [];
  const program = Promise.withResolvers<void>();
  const patience = Promise.withResolvers<void>();
  const heard: { answer: (tidied: Tidied) => void } = {
    answer: () => undefined,
  };
  const tidier = createTidier({
    onChange: () => did.push("changed"),
    patience: () => patience.promise,
    report: () => did.push("reported"),
    start: (answer) => {
      heard.answer = answer;
      return {
        ask: (text) => did.push(text),
        end: () => did.push("ended"),
        ended: program.promise,
      };
    },
  });
  return {
    answer: (text: string) => {
      heard.answer({ kind: "tidied", text });
    },
    did,
    fail: () => {
      program.reject(new Error("no"));
    },
    lacks: (bytes: number) => {
      heard.answer({ bytes, kind: "not_downloaded" });
    },
    loads: () => {
      heard.answer({ kind: "loading" });
    },
    losePatience: patience.resolve,
    tidier,
  };
};

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe(createTidier, () => {
  it("tidies each sentence once another follows it", () => {
    const { answer, did, tidier } = played();
    expect(tidier.soFar("Um, we should, we")).toBe("We should, we");
    expect(tidier.soFar("Um, we should, we could go. And")).toBe(
      "We should, we could go. And",
    );
    expect(did).toEqual(["Um, we should, we could go."]);
    answer("We could go.");
    expect(did.slice(1)).toEqual(["changed"]);
    expect(tidier.soFar("Um, we should, we could go. And uh")).toBe(
      "We could go. And",
    );
  });

  it("asks one at a time, for what the newest words lack", () => {
    const { answer, did, tidier } = played();
    tidier.soFar("One. Two. Thr");
    tidier.soFar("One. Too. Three. F");
    answer("One.");
    answer("Too.");
    answer("Three.");
    expect(did.filter((what) => what !== "changed")).toEqual([
      "One.",
      "Too.",
      "Three.",
    ]);
  });

  it("answers the whole once every sentence is tidied", async () => {
    const { answer, tidier } = played();
    tidier.soFar("I uh, I came. I s");
    const whole = tidier.whole("I uh, I came. Um. I saw.");
    answer("I came.");
    answer("I saw.");
    expect(await whole).toBe("I came. I saw.");
  });

  it("still waits for the last sentence when what is shown is asked for", async () => {
    const { answer, did, tidier } = played();
    const whole = tidier.whole("One, one is here. Um, two is.");
    // As dictation does at each change, to show it.
    tidier.soFar("One, one is here. Um, two is.");
    answer("One is here.");
    expect(tidier.soFar("One, one is here. Um, two is.")).toBe(
      "One is here. Two is.",
    );
    answer("Two is!");
    expect(await whole).toBe("One is here. Two is!");
    expect(did.filter((what) => what !== "changed")).toEqual([
      "One, one is here.",
      "Um, two is.",
    ]);
  });

  it("keeps what was said where tidying would change what it means", async () => {
    const { answer, tidier } = played();
    const whole = tidier.whole("Um, what is two plus two?");
    answer("Four.");
    expect(await whole).toBe("What is two plus two?");
  });

  it("only drops the fillers once the program fails", async () => {
    const { did, fail, tidier } = played();
    const whole = tidier.whole("Um, we should, we could go.");
    fail();
    expect(await whole).toBe("We should, we could go.");
    expect(await tidier.whole("Uh, yes.")).toBe("Yes.");
    expect(did).toEqual(["Um, we should, we could go.", "reported"]);
  });

  it("says what is missing, and drops the fillers meanwhile", async () => {
    const { lacks, tidier } = played();
    const whole = tidier.whole("Um, we should, we could go.");
    lacks(7);
    expect(await whole).toBe("We should, we could go.");
    expect(await tidier.lacks).toBe(7);
  });

  it("lacks nothing when the model is here, or the program fails", async () => {
    const here = played();
    here.loads();
    expect(await here.tidier.lacks).toBe(0);
    const broken = played();
    broken.fail();
    expect(await broken.tidier.lacks).toBe(0);
  });

  it("waits only so long", async () => {
    const { answer, losePatience, tidier } = played();
    const whole = tidier.whole("Um, one, one is here. Um, two.");
    answer("One is here.");
    losePatience();
    expect(await whole).toBe("One is here. Two.");
  });

  it("ends the program", async () => {
    const { did, fail, tidier } = played();
    tidier.end();
    fail();
    await settled();
    expect(did).toEqual(["ended"]);
  });
});
