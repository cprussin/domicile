import { describe, expect, it } from "bun:test";

import type { Canvas2D } from "./numbered-picture";
import { drawNumbers } from "./numbered-picture";

/** A canvas that writes down what is drawn on it. */
const recording = (): { calls: string[]; canvas: Canvas2D } => {
  const calls: string[] = [];
  const call =
    (name: string) =>
    (...at: (number | string)[]) => {
      calls.push([name, ...at].join(" "));
    };
  const canvas: Canvas2D = {
    arc: (x, y, radius) => {
      calls.push(`arc ${x.toString()} ${y.toString()} ${radius.toString()}`);
    },
    beginPath: call("beginPath"),
    fill: call("fill"),
    fillStyle: "",
    fillText: (text, x, y) => {
      calls.push(`fillText ${text} ${x.toString()} ${y.toString()}`);
    },
    font: "",
    lineWidth: 1,
    strokeRect: call("strokeRect"),
    strokeStyle: "",
    textAlign: "start",
    textBaseline: "alphabetic",
  };
  return { calls, canvas };
};

describe(drawNumbers, () => {
  it("outlines and numbers each element, in the picture's pixels", () => {
    const { calls, canvas } = recording();
    drawNumbers(
      canvas,
      [
        { box: new DOMRect(15, 20, 30, 40), number: 1 },
        { box: new DOMRect(100, 50, 5, 5), number: 3 },
      ],
      2,
    );
    expect(calls.filter((call) => call.startsWith("strokeRect"))).toEqual([
      // The light line under the colored one, then it, for each.
      "strokeRect 30 40 60 80",
      "strokeRect 30 40 60 80",
      "strokeRect 200 100 10 10",
      "strokeRect 200 100 10 10",
    ]);
    expect(calls.filter((call) => call.startsWith("fillText"))).toEqual([
      "fillText 1 30 40",
      "fillText 3 200 100",
    ]);
  });

  it("keeps the number of an element at the page's edge in the picture", () => {
    const { calls, canvas } = recording();
    drawNumbers(canvas, [{ box: new DOMRect(0, -50, 30, 100), number: 1 }], 1);
    expect(calls.filter((call) => call.startsWith("fillText"))).toEqual([
      "fillText 1 12 12",
    ]);
  });
});
