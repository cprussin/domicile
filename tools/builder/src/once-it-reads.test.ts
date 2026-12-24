import { describe, expect, it } from "bun:test";

import { onceItReads } from "./once-it-reads";

describe("onceItReads", () => {
  it("answers what `read` does, with nothing said", async () => {
    const said: string[] = [];

    expect(
      await onceItReads(
        (file) => file("/shell.ts"),
        () => "a shell",
        (why) => said.push(why),
      ),
    ).toBe("a shell");
    expect(said).toEqual([]);
  });

  it("reads again once a file it read changes, or one it missed is made", async () => {
    const files = new Map([["/shell.ts", "broken"]]);
    const said: string[] = [];
    const edits = [
      () => files.set("/unread.ts", "an edit to a file it never read"),
      () => files.set("/shell.ts", "imports bar"),
      () => files.set("/bar.ts", "a bar"),
    ];

    const answer = await onceItReads(
      (file) => {
        if (file("/shell.ts") === "broken") {
          throw new Error("shell.ts:1: broken");
        }
        const bar = file("/bar.ts");
        if (bar === undefined) {
          throw new Error("no file at /bar.ts");
        }
        return bar;
      },
      (file) => files.get(file),
      (why) => said.push(why),
      () => {
        edits.shift()?.();
        return Promise.resolve();
      },
    );

    expect(answer).toBe("a bar");
    expect(said).toEqual(["shell.ts:1: broken", "no file at /bar.ts"]);
  });
});
