// The app's say in which HID, USB or serial device a page gets, Electron's
// `select-hid-device`, `select-usb-device` and `select-serial-port`. The engine
// asks for each page's request; with no listener the page gets none, as in
// Electron. See "Sessions" in docs/architecture/ELECTRON-APPS.md.

import type { EventEmitter } from "node:events";
import type { z } from "zod";
import type { electronEventSchema } from "../engine-wire-schemas.ts";
import type { ElectronRequest } from "../engine-wire-types.ts";
import { hidDevice, serialPort, usbDevice } from "./devices.ts";

/** A page's request for a device. */
export type IncomingDeviceRequest = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "device_request" }
>;
/** A device that came or went while a request waits. */
export type IncomingDeviceChange = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "device_changed" }
>;
/** A device a page gave up, with its `forget()`. */
export type IncomingDeviceRevoked = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "device_revoked" }
>;

export type DeviceMessage = Extract<
  ElectronRequest,
  { readonly type: "device_answer" }
>;

type Devices = IncomingDeviceRequest["devices"];

type From = Pick<
  IncomingDeviceRequest,
  "frame" | "main_frame" | "session" | "window"
>;

type Page = { readonly getURL: () => string };

/** The app's sessions and pages, as the events name them. */
type App = {
  readonly sessionOf: (partition: string) => Pick<EventEmitter, "emit">;
  readonly frameOf: (from: From) => unknown;
  readonly webContentsOf: (window: number) => Page | undefined;
  /** What the session's permission check handler says, true with none. */
  readonly allows: (
    session: string,
    page: Page | null,
    permission: "hid" | "serial" | "usb",
    origin: string,
  ) => boolean;
};

/** Asks the app's listeners about devices. `send` tells the engine. */
export const createDeviceChoosers = (
  send: (message: DeviceMessage) => void,
  { allows, frameOf, sessionOf, webContentsOf }: App,
) => {
  const pageOf = ({ window }: From) =>
    window === undefined ? null : (webContentsOf(window) ?? null);

  const hear = (incoming: IncomingDeviceRequest) => {
    let answered = false;
    /** Gives the page the device `picked` names, or none. */
    const answer = (picked?: unknown) => {
      if (!answered) {
        answered = true;
        send({
          ask: incoming.ask,
          type: "device_answer",
          ...(typeof picked === "string" && picked !== ""
            ? { device: picked }
            : {}),
        });
      }
    };
    const { args, name, permission } = asked(
      incoming.devices,
      () => frameOf(incoming),
      () => pageOf(incoming),
    );
    const session = sessionOf(incoming.session);
    try {
      const event = preventable();
      if (
        allows(
          incoming.session,
          // Electron names no page for the other two.
          permission === "serial" ? pageOf(incoming) : null,
          permission,
          incoming.security_origin,
        )
      ) {
        session.emit(name, event, ...args(), answer);
      }
      if (!event.defaultPrevented) {
        answer();
      }
    } catch (error) {
      // As in Electron, the throw is the app's to see, and gives nothing.
      answer();
      throw error;
    }
  };

  const heardChange = (change: IncomingDeviceChange) => {
    const { hid, serial, usb } = change.devices;
    const session = sessionOf(change.session);
    for (const device of hid ?? []) {
      session.emit(
        change.added ? "hid-device-added" : "hid-device-removed",
        preventable(),
        {
          device: hidDevice(device),
          frame: frameOf(change),
        },
      );
    }
    for (const port of serial ?? []) {
      session.emit(
        change.added ? "serial-port-added" : "serial-port-removed",
        preventable(),
        serialPort(port),
        pageOf(change),
      );
    }
    for (const device of usb ?? []) {
      session.emit(
        change.added ? "usb-device-added" : "usb-device-removed",
        preventable(),
        usbDevice(device),
        pageOf(change),
      );
    }
  };

  // As Electron, which gives the frame of a serial port's page alone.
  const heardRevoked = (revoked: IncomingDeviceRevoked) => {
    const { hid, serial, usb } = revoked.devices;
    const session = sessionOf(revoked.session);
    const { origin } = revoked;
    for (const device of hid ?? []) {
      session.emit("hid-device-revoked", preventable(), {
        device: hidDevice(device),
        origin,
      });
    }
    for (const port of serial ?? []) {
      session.emit("serial-port-revoked", preventable(), {
        frame: frameOf(revoked),
        origin,
        port: serialPort(port),
      });
    }
    for (const device of usb ?? []) {
      session.emit("usb-device-revoked", preventable(), {
        device: usbDevice(device),
        origin,
      });
    }
  };

  return { hear, heardChange, heardRevoked };
};

/** The event that asks for one of `devices`, and what it hands a listener. */
const asked = (
  { hid, serial, usb }: Devices,
  frame: () => unknown,
  page: () => unknown,
) => {
  if (hid !== undefined) {
    return {
      args: () => [{ deviceList: hid.map(hidDevice), frame: frame() }],
      name: "select-hid-device",
      permission: "hid",
    } as const;
  } else if (serial !== undefined) {
    return {
      args: () => [serial.map(serialPort), page()],
      name: "select-serial-port",
      permission: "serial",
    } as const;
  } else if (usb === undefined) {
    throw new Error("the engine asked for a device of no kind");
  } else {
    return {
      args: () => [{ deviceList: usb.map(usbDevice), frame: frame() }],
      name: "select-usb-device",
      permission: "usb",
    } as const;
  }
};

const preventable = () => {
  const event = {
    defaultPrevented: false,
    preventDefault: () => {
      event.defaultPrevented = true;
    },
  };
  return event;
};
