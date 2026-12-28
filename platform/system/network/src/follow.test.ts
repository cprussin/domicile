import { describe, expect, it } from "bun:test";
import { Ok } from "@cprussin/option-result";
import type { Reading } from "@domicile-desktop/sdk/desktop/dbus-properties";
import { Bus } from "@domicile-desktop/sdk/system";
import { fakeBus, propertiesChanged, reports } from "./fake-bus.fixture";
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
      { bus: Bus.System, sender: "net.connman.iwd" },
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

    await bus.send(propertiesChanged("/", "net.connman.iwd", {}));

    expect(await seen.next()).toStrictEqual(Ok("read"));
  });

  it("reports a service that stops during a read as gone", async () => {
    const bus = fakeBus(() => {
      throw new Error("test: nothing calls the bus");
    });
    const reading = Promise.withResolvers<Reading<string>>();
    const seen = reports<string>();
    followBus(
      bus.domicile,
      { bus: Bus.System, sender: "net.connman.iwd" },
      () => reading.promise,
      seen.on,
    );

    bus.owners.change("net.connman.iwd", "");
    // A later signal of the service that left changes nothing.
    await bus.send(propertiesChanged("/", "net.connman.iwd", {}));
    reading.resolve({ matters: () => false, value: Ok("read") });

    expect(await seen.next()).toStrictEqual(Ok("read"));
    expect((await seen.next()).isErr()).toBe(true);
  });
});
