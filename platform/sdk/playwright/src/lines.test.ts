import { describe, expect, it } from "bun:test";
import { once } from "node:events";
import { Readable } from "node:stream";
import { eachLine } from "./lines.ts";

describe("eachLine", () => {
  it("joins a line that comes in parts, and splits lines that come together", async () => {
    expect(await linesOf(["one", "\ntwo\nth", "r", "ee\n"])).toStrictEqual([
      "one",
      "two",
      "three",
    ]);
  });

  it("splits at a newline alone, since JSON leaves other breaks bare", async () => {
    expect(await linesOf(["a\u2028b\u2029c\r\n"])).toStrictEqual([
      "a\u2028b\u2029c\r",
    ]);
  });
});

const linesOf = async (parts: readonly string[]) => {
  const stream = Readable.from(parts);
  const lines: string[] = [];
  eachLine(stream, (line) => lines.push(line));
  await once(stream, "end");
  return lines;
};
