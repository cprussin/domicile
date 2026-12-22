import { describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { Bus } from "@domicile-desktop/sdk/system";

import { fakeBus, propertiesChanged, reports } from "./fake-bus";
import type { Reading } from "./follow";
import { followBus } from "./follow";

describe("followBus", () => {
  it("logs a read that throws, and reads again on the next signal", async () => {
    const bus = fakeBus(() => {
      throw new Error("test: nothing calls the bus");
    });
    const broken = new Error("the service broke its interface");
    const reads: (() => Promise<Reading<string>>)[] = [
      () => Promise.reject(broken),
      () => Promise.resolve({ matters: () => true, value: Ok("read") }),
    ];
    const logged = Promise.withResolvers<unknown[]>();
    const seen = reports<string>();
    followBus(
      bus.domicile,
      { bus: Bus.System },
      () => {
        const read = reads.shift();
        if (read === undefined) {
          throw new Error("test: no read left");
        } else {
          return read();
        }
      },
      seen.on,
      {
        error: (...said) => {
          logged.resolve(said);
        },
      },
    );
    expect(await logged.promise).toStrictEqual([
      "Failed to read the network",
      broken,
    ]);

    await bus.send(propertiesChanged("/", "org.example", {}));

    expect(await seen.next()).toStrictEqual(Ok("read"));
  });
});
