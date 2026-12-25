import { beforeEach, describe, expect, it } from "bun:test";
import { z } from "zod";

import { kept } from "./kept";

const places = kept("showcase.places.v1", z.array(z.string()), []);

beforeEach(() => {
  localStorage.clear();
});

describe("kept", () => {
  it("answers what was written, and its default before that", () => {
    expect(places.read()).toEqual([]);
    places.write(["a"]);
    expect(places.read()).toEqual(["a"]);
  });

  it("answers its default for what another shell or version left there", () => {
    localStorage.setItem("showcase.places.v1", '{"a":1}');
    expect(places.read()).toEqual([]);
    localStorage.setItem("showcase.places.v1", "{");
    expect(places.read()).toEqual([]);
  });
});
