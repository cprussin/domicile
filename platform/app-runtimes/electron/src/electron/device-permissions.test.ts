import { describe, expect, it } from "bun:test";

import type {
  DevicePermissionMessage,
  IncomingDevicePermissionCheck,
} from "./device-permissions.ts";
import { createDevicePermissions } from "./device-permissions.ts";

const SERIAL: IncomingDevicePermissionCheck["devices"] = {
  serial: [
    {
      display_name: "Board",
      id: "port-1",
      name: "ttyUSB0",
      product_id: 2,
      serial_number: "s",
      vendor_id: 1,
    },
  ],
};

const setUp = () => {
  const sent: DevicePermissionMessage[] = [];
  const permissions = createDevicePermissions((message) => sent.push(message));
  const check = (devices = SERIAL) => {
    sent.length = 0;
    permissions.hear({
      ask: 7,
      devices,
      origin: "https://a.test",
      session: "persist:a",
      type: "device_permission_check",
    });
  };
  return { ...permissions, check, sent };
};

const answers = (granted: boolean): DevicePermissionMessage[] => [
  { ask: 7, granted, type: "device_permission_answer" },
];

describe(createDevicePermissions, () => {
  it("tells the engine whether a session has a handler", () => {
    const { forSession, sent } = setUp();
    const set = forSession("persist:a");

    set(() => true);
    set(null);

    const said = { session: "persist:a", type: "device_permission_handler" };
    expect(sent).toEqual([
      { ...said, handle: true },
      { ...said, handle: false },
    ] as DevicePermissionMessage[]);
  });

  it("takes only a function or null", () => {
    const set = setUp().forSession("") as (handler: unknown) => void;
    for (const wrong of ["yes", undefined]) {
      expect(() => {
        set(wrong);
      }).toThrow("Must pass null or function");
    }
  });

  it("asks the session's handler as Electron does", () => {
    const { check, forSession } = setUp();
    const asked: unknown[] = [];
    forSession("")(() => {
      throw new Error("another session's");
    });
    forSession("persist:a")((details) => asked.push(details) > 0);

    check();
    check({
      hid: [
        {
          collections: [],
          guid: "g",
          id: "hid-1",
          name: "Pad",
          product_id: 2,
          vendor_id: 1,
        },
      ],
    });
    check({
      serial: [
        {
          bluetooth_path: "/dev/rfcomm0",
          display_name: "Watch",
          id: "port-2",
          name: "rfcomm0",
        },
      ],
    });

    const origin = "https://a.test";
    expect(asked).toEqual([
      {
        device: {
          name: "Board",
          product_id: 2,
          serial_number: "s",
          vendor_id: 1,
        },
        deviceType: "serial",
        origin,
      },
      {
        device: {
          collections: [],
          guid: "g",
          name: "Pad",
          productId: 2,
          vendorId: 1,
        },
        deviceType: "hid",
        origin,
      },
      {
        device: { bluetooth_device_path: "/dev/rfcomm0", name: "Watch" },
        deviceType: "serial",
        origin,
      },
    ]);
  });

  it("answers what the handler says, read as a boolean", () => {
    const { check, forSession, sent } = setUp();
    for (const [says, granted] of [
      [true, true],
      ["yes", true],
      [false, false],
      [undefined, false],
    ] as const) {
      forSession("persist:a")(() => says as boolean);
      check();
      expect(sent).toEqual(answers(granted));
    }
  });

  it("grants nothing when the handler throws or is gone", () => {
    const { check, forSession, sent } = setUp();
    check();
    expect(sent).toEqual(answers(false));

    forSession("persist:a")(() => {
      throw new Error("no idea");
    });
    expect(() => {
      check();
    }).toThrow("no idea");
    expect(sent).toEqual(answers(false));
  });

  it("refuses to ask about no device", () => {
    const { check, forSession } = setUp();
    forSession("persist:a")(() => true);
    expect(() => {
      check({});
    }).toThrow("no device");
  });
});
