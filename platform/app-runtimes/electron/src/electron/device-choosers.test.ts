import { describe, expect, it } from "bun:test";
import { EventEmitter } from "node:events";

import type {
  DeviceMessage,
  IncomingDeviceChange,
  IncomingDeviceRequest,
  IncomingDeviceRevoked,
} from "./device-choosers.ts";
import { createDeviceChoosers } from "./device-choosers.ts";

type Devices = IncomingDeviceRequest["devices"];

const HID: Devices = {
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
};
const SERIAL: Devices = {
  serial: [{ id: "port-1", name: "ttyUSB0", product_id: 2, vendor_id: 4660 }],
};
const USB: Devices = {
  usb: [
    {
      active_configuration: 0,
      configurations: [],
      device_class: 1,
      device_protocol: 3,
      device_subclass: 2,
      device_version_major: 4,
      device_version_minor: 5,
      device_version_subminor: 6,
      id: "usb-1",
      manufacturer_name: "Maker",
      product_id: 2,
      product_name: "Key",
      serial_number: "s",
      usb_version_major: 7,
      usb_version_minor: 8,
      usb_version_subminor: 9,
      vendor_id: 1,
    },
  ],
};

const FRAME = { is: "frame" };
const PAGE = { getURL: () => "https://a.test/" };

const HID_DEVICE = {
  collections: [],
  deviceId: "hid-1",
  guid: "g",
  name: "Pad",
  productId: 2,
  vendorId: 1,
};
const SERIAL_PORT = {
  portId: "port-1",
  portName: "ttyUSB0",
  productId: "2",
  vendorId: "4660",
};
const USB_DEVICE = {
  configuration: null,
  configurations: [],
  deviceClass: 1,
  deviceId: "usb-1",
  deviceProtocol: 3,
  deviceSubclass: 2,
  deviceVersionMajor: 4,
  deviceVersionMinor: 5,
  deviceVersionSubminor: 6,
  manufacturerName: "Maker",
  productId: 2,
  productName: "Key",
  serialNumber: "s",
  usbVersionMajor: 7,
  usbVersionMinor: 8,
  usbVersionSubminor: 9,
  vendorId: 1,
};

/** Each kind, with the event that asks for it and what that is handed. */
const KINDS = [
  {
    changed: "hid-device",
    changedArgs: [{ device: HID_DEVICE, frame: FRAME }],
    checkedFor: null,
    devices: HID,
    permission: "hid",
    revokedArgs: { device: HID_DEVICE },
    select: "select-hid-device",
    selectArgs: [{ deviceList: [HID_DEVICE], frame: FRAME }],
  },
  {
    changed: "serial-port",
    changedArgs: [SERIAL_PORT, PAGE],
    checkedFor: PAGE,
    devices: SERIAL,
    permission: "serial",
    revokedArgs: { frame: FRAME, port: SERIAL_PORT },
    select: "select-serial-port",
    selectArgs: [[SERIAL_PORT], PAGE],
  },
  {
    changed: "usb-device",
    changedArgs: [USB_DEVICE, PAGE],
    checkedFor: null,
    devices: USB,
    permission: "usb",
    revokedArgs: { device: USB_DEVICE },
    select: "select-usb-device",
    selectArgs: [{ deviceList: [USB_DEVICE], frame: FRAME }],
  },
] as const;

const FROM = {
  frame: { process: 4, routing: 5 },
  main_frame: true,
  session: "persist:a",
  window: 1,
};

const setUp = (allows: () => boolean = () => true) => {
  const sent: DeviceMessage[] = [];
  const checks: unknown[] = [];
  const session = new EventEmitter();
  const other = new EventEmitter();
  const { hear, heardChange, heardRevoked } = createDeviceChoosers(
    (message) => sent.push(message),
    {
      allows: (...asked) => {
        checks.push(asked);
        return allows();
      },
      frameOf: () => FRAME,
      sessionOf: (partition) => (partition === "persist:a" ? session : other),
      webContentsOf: () => PAGE,
    },
  );
  const ask = (devices: Devices) => {
    const request: IncomingDeviceRequest = {
      ...FROM,
      ask: 7,
      devices,
      security_origin: "https://a.test/",
      type: "device_request",
    };
    hear(request);
  };
  const change = (devices: Devices, added: boolean) => {
    const event: IncomingDeviceChange = {
      ...FROM,
      added,
      devices,
      type: "device_changed",
    };
    heardChange(event);
  };
  const revoke = (devices: Devices) => {
    const event: IncomingDeviceRevoked = {
      ...FROM,
      devices,
      origin: "https://a.test",
      type: "device_revoked",
    };
    heardRevoked(event);
  };
  return { ask, change, checks, other, revoke, sent, session };
};

const gives = (device?: string): DeviceMessage => ({
  ask: 7,
  type: "device_answer",
  ...(device === undefined ? {} : { device }),
});

type Listener = (
  event: { preventDefault: () => void },
  ...rest: readonly unknown[]
) => void;

/** A listener that prevents the default, then answers with `picks`. */
const picking =
  (...picks: readonly unknown[]): Listener =>
  (event, ...rest) => {
    event.preventDefault();
    const callback = rest.at(-1) as (device?: unknown) => void;
    for (const pick of picks) {
      callback(pick);
    }
  };

describe("an app's device choosers", () => {
  for (const kind of KINDS) {
    describe(kind.permission, () => {
      it("give nothing with no listener", () => {
        const { ask, other, sent } = setUp();
        other.on(kind.select, picking("not asked"));
        ask(kind.devices);
        expect(sent).toEqual([gives()]);
      });

      it("hand the listener what Electron does and take its pick", () => {
        const { ask, sent, session } = setUp();
        let heard: readonly unknown[] = [];
        session.on(kind.select, (event, ...rest) => {
          heard = rest.slice(0, -1);
          picking("chosen")(event, ...rest);
        });
        ask(kind.devices);
        expect(heard).toEqual([...kind.selectArgs]);
        expect(sent).toEqual([gives("chosen")]);
      });

      it("ask the app's permission check first", () => {
        const { ask, checks, sent, session } = setUp(() => false);
        session.on(kind.select, picking("chosen"));
        ask(kind.devices);
        expect(checks).toEqual([
          ["persist:a", kind.checkedFor, kind.permission, "https://a.test/"],
        ]);
        expect(sent).toEqual([gives()]);
      });

      it("tell the app what a page gave up", () => {
        const { revoke, session } = setUp();
        const heard: unknown[] = [];
        session.on(`${kind.changed}-revoked`, (_event, ...rest) => {
          heard.push(...rest);
        });
        revoke(kind.devices);
        expect(heard).toEqual([
          { ...kind.revokedArgs, origin: "https://a.test" },
        ]);
      });

      it("tell the app what comes and goes", () => {
        const { change, session } = setUp();
        const heard: unknown[] = [];
        for (const what of ["added", "removed"]) {
          session.on(`${kind.changed}-${what}`, (_event, ...rest) => {
            heard.push([what, ...rest]);
          });
        }
        change(kind.devices, true);
        change(kind.devices, false);
        expect(heard).toEqual([
          ["added", ...kind.changedArgs],
          ["removed", ...kind.changedArgs],
        ]);
      });
    });
  }

  it("give nothing when the listener doesn't prevent the default", () => {
    const { ask, sent, session } = setUp();
    let late: ((device: string) => void) | undefined;
    session.on("select-hid-device", (_event, _details, callback) => {
      late = callback;
    });
    ask(HID);
    late?.("hid-1");
    expect(sent).toEqual([gives()]);
  });

  it("take a pick made later", () => {
    const { ask, sent, session } = setUp();
    let later: ((device: string) => void) | undefined;
    session.on("select-hid-device", (event, _details, callback) => {
      event.preventDefault();
      later = callback;
    });
    ask(HID);
    expect(sent).toEqual([]);
    later?.("hid-1");
    expect(sent).toEqual([gives("hid-1")]);
  });

  it("take only the first answer", () => {
    const { ask, sent, session } = setUp();
    session.on("select-hid-device", picking("hid-1", "hid-2"));
    ask(HID);
    expect(sent).toEqual([gives("hid-1")]);
  });

  for (const nothing of [undefined, null, "", 3]) {
    it(`give nothing for ${JSON.stringify(nothing)}`, () => {
      const { ask, sent, session } = setUp();
      session.on("select-hid-device", picking(nothing));
      ask(HID);
      expect(sent).toEqual([gives()]);
    });
  }

  it("give nothing when the listener throws, which the app sees", () => {
    const { ask, sent, session } = setUp();
    session.on("select-hid-device", (event) => {
      event.preventDefault();
      throw new Error("the app's own");
    });
    expect(() => {
      ask(HID);
    }).toThrow("the app's own");
    expect(sent).toEqual([gives()]);
  });

  it("refuse a request that names no kind", () => {
    const { ask } = setUp();
    expect(() => {
      ask({});
    }).toThrow("a device of no kind");
  });
});
