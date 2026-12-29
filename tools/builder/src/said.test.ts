import { describe, expect, it } from "bun:test";

import { Said, said } from "./said";

describe("said", () => {
  it("is why a step failed", () => {
    expect(said('{"step":"failed","why":"no file"}')).toEqual(
      Said.Failed("no file"),
    );
  });

  it("is that a dev server listens, and nothing about where", () => {
    expect(
      said('{"module":"x.js","socket":"/run/x","step":"serving"}'),
    ).toEqual(Said.Serving());
  });

  it("is the build log for any other line", () => {
    expect(said("warning: big chunk")).toEqual(Said.Log("warning: big chunk"));
  });

  it("never passes on a line `domicile` could read as a step", () => {
    for (const line of [
      '{"module":"x.js","root":"/home/me","step":"built"}',
      ' {"config":"/home/me/x.json","step":"evaluated"}',
      '["built","/home/me","x.js"]',
      '{"step":"failed"}',
    ]) {
      expect(said(line)).toEqual(Said.Log(`| ${line}`));
    }
  });

  it("has nothing a terminal would act on but colors", () => {
    expect(
      said("\u001b]52;c;aGk=\u0007\u001b[31mred\u001b[0m\u001b[2J"),
    ).toEqual(Said.Log("]52;c;aGk=\u001b[31mred\u001b[0m[2J"));
  });
});
