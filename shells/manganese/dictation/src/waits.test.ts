import { expect, it } from "bun:test";
import { waits } from "./waits";

it("settles what waits once it is so", async () => {
  const up = waits();
  await up.until();
  up.set(false);
  const order: string[] = [];
  const waited = up.until().then(() => order.push("up"));
  await Promise.resolve();
  order.push("still held");
  up.set(true);
  await waited;
  expect(order).toEqual(["still held", "up"]);
});
