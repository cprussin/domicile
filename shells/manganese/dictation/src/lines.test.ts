import { expect, it } from "bun:test";
import { linesOf } from "./lines";

it("reads each line whole, however the bytes are cut", async () => {
  const bytes = new TextEncoder().encode("one\ntwö\nthree");
  const lines: string[] = [];
  await linesOf(
    new ReadableStream({
      start: (controller) => {
        // Cuts the ö in two.
        controller.enqueue(bytes.slice(0, 7));
        controller.enqueue(bytes.slice(7));
        controller.close();
      },
    }),
    (line) => lines.push(line),
  );
  expect(lines).toEqual(["one", "twö", "three"]);
});
