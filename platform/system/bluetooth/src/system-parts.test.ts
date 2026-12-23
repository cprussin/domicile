import { describe, expect, it } from "bun:test";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import {
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import {
  connect,
  disconnect,
  forget,
  pair,
  setPowered,
  startDiscovery,
  stopDiscovery,
} from "./bluetooth";

const ADAPTER = "/org/bluez/hci0";
const DEVICE = `${ADAPTER}/dev_00_11_22_33_44_55`;

describe("a Bluetooth panel", () => {
  it("sends only the recorded calls", async () => {
    const { host, sent } = recordingHost({ [`${DEVICE} Pair`]: [] });
    const domicile = appDesktop(host);

    await setPowered(domicile, ADAPTER, true);
    await setPowered(domicile, ADAPTER, false);
    await startDiscovery(domicile, ADAPTER);
    await stopDiscovery(domicile, ADAPTER);
    // Trusts it once paired.
    await pair(domicile, DEVICE);
    await connect(domicile, DEVICE);
    await disconnect(domicile, DEVICE);
    await forget(domicile, { adapter: ADAPTER, path: DEVICE });

    expect(sent).toEqual(unlockedCalls("system-bluetooth"));
  });
});
