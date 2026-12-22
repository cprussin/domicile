import { describe, expect, it } from "bun:test";

import { createLineFramer } from "./line-framer.ts";

describe(createLineFramer, () => {
  it("gives each line once its end arrives, however it was split", () => {
    const frame = createLineFramer();

    expect(frame("on")).toEqual([]);
    expect(frame("e\ntwo\n\nthr")).toEqual(["one", "two", ""]);
    expect(frame("ee")).toEqual([]);
    expect(frame("\n")).toEqual(["three"]);
    expect(frame("four\n")).toEqual(["four"]);
  });

  it("searches each piece of a long line once", () => {
    const searched: string[] = [];
    const frame = createLineFramer((text) => {
      searched.push(text);
      return text.split("\n");
    });

    frame("aa");
    frame("bb");
    expect(frame("cc\n")).toEqual(["aabbcc"]);

    expect(searched).toEqual(["aa", "bb", "cc\n"]);
  });
});
