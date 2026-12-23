import { describe, expect, it } from "bun:test";
import { allFromWire, allToWire, fromWire, toWire } from "./wire-values.ts";

describe(toWire, () => {
  it("carries what JSON carries as JSON does", () => {
    expect(toWire({ a: [1, null], b: "c", d: undefined })).toEqual({
      a: [1, null],
      b: "c",
    });
  });

  it("tags what a structured clone carries and JSON doesn't", () => {
    const error = new TypeError("no");
    expect(
      toWire([
        undefined,
        new Date(5),
        new Map([["a", new Date(6)]]),
        new Set([1]),
        Number.NaN,
        12n,
        error,
      ]),
    ).toEqual([
      { $domicileValue: ["undefined"] },
      { $domicileValue: ["date", 5] },
      { $domicileValue: ["map", [["a", { $domicileValue: ["date", 6] }]]] },
      { $domicileValue: ["set", [1]] },
      { $domicileValue: ["number", "NaN"] },
      { $domicileValue: ["bigint", "12"] },
      {
        $domicileValue: [
          "error",
          { message: "no", name: "TypeError", stack: error.stack },
        ],
      },
    ]);
  });

  it("carries every kind of bytes as base64", () => {
    const backing = new Uint8Array([9, 1, 2, 255, 9]).buffer;

    expect(
      toWire([
        Buffer.from([1, 2, 255]),
        new Uint8Array(backing, 1, 3),
        new DataView(backing, 1, 3),
        backing.slice(1, 4),
      ]),
    ).toEqual([
      { $domicileBytes: "AQL/" },
      { $domicileBytes: "AQL/" },
      { $domicileBytes: "AQL/" },
      { $domicileBytes: "AQL/" },
    ]);
  });
});

describe(fromWire, () => {
  it("gives a page's bytes back as Buffers, wherever they are", () => {
    const got = fromWire({ deep: [{ $domicileBytes: "AQL/" }], n: 1 });

    expect(got).toEqual({ deep: [Buffer.from([1, 2, 255])], n: 1 });
    expect(Buffer.isBuffer((got as { deep: unknown[] }).deep[0])).toBe(true);
  });

  it("leaves an object with more than the one key as it is", () => {
    expect(fromWire({ $domicileBytes: "AQL/", other: 1 })).toEqual({
      $domicileBytes: "AQL/",
      other: 1,
    });
  });

  it("round-trips what a structured clone carries", () => {
    const values = [
      undefined,
      new Date(5),
      new Map<unknown, unknown>([["a", new Set([new Date(6)])]]),
      Number.NEGATIVE_INFINITY,
      12n,
      { deep: [undefined, new Uint8Array([1])] },
    ];

    expect(allFromWire(allToWire(values))).toEqual([
      ...values.slice(0, -1),
      { deep: [undefined, Buffer.from([1])] },
    ]);
  });

  it("gives an invalid Date back as one", () => {
    const got = fromWire(toWire(new Date(Number.NaN)));

    expect((got as Date).getTime()).toBeNaN();
  });

  it("gives an error back as an error of its kind", () => {
    const error = new RangeError("too far");
    const got = fromWire(toWire(error));

    expect(got instanceof RangeError).toBe(true);
    expect(got).toMatchObject({
      message: "too far",
      name: "RangeError",
      stack: error.stack,
    });
  });

  it("gives a page's own object that looks like a tag as it is", () => {
    const values = [
      { $domicileValue: ["x"] },
      { $domicileValue: ["map", 5] },
      { $domicileValue: ["error"] },
      { $domicileValue: ["bigint", "q"] },
      { $domicileValue: ["bigint", 5] },
      { $domicileValue: ["toString", {}] },
    ];

    expect(allFromWire(values)).toEqual(values);
  });

  it("reads what looks like tags inside each other once", () => {
    let value: unknown = {};
    for (let depth = 0; depth < 60; depth++) {
      value = { $domicileValue: ["map", [value, 5]] };
    }

    expect(fromWire(value)).toEqual(value);
  });

  it("round-trips VS Code's IPC message, a Uint8Array", () => {
    const message = new Uint8Array([0, 1, 2, 3, 250]);

    expect(allFromWire(toWire([message]) as unknown[])).toEqual([
      Buffer.from(message),
    ]);
  });
});
