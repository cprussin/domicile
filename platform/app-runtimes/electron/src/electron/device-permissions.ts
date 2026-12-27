// The app's say in whether a page may use a HID, USB or serial device,
// Electron's `session.setDevicePermissionHandler`. While a session has one, the
// engine asks it each time a page lists its devices, opens one or is told that
// one came, in place of what the app picked before. See "Sessions" in
// docs/architecture/ELECTRON-APPS.md.

import type { z } from "zod";
import type { electronEventSchema } from "../engine-wire-schemas.ts";
import type { ElectronRequest } from "../engine-wire-types.ts";
import { hidDeviceKept, serialPortKept, usbDevice } from "./devices.ts";

/** Electron's `DevicePermissionHandlerHandlerDetails`. */
export type DevicePermissionDetails = {
  readonly deviceType: "hid" | "serial" | "usb";
  readonly origin: string;
  readonly device: object;
};

/** Electron's handler: whether `origin` may use `device`. */
export type DevicePermissionHandler = (
  details: DevicePermissionDetails,
) => boolean;

export type SetDevicePermissionHandler = (
  handler: DevicePermissionHandler | null,
) => void;

/** A page about to use a device. */
export type IncomingDevicePermissionCheck = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "device_permission_check" }
>;

export type DevicePermissionMessage = Extract<
  ElectronRequest,
  {
    readonly type: "device_permission_handler" | "device_permission_answer";
  }
>;

/** The handlers of an app's sessions. `send` tells the engine of them. */
export const createDevicePermissions = (
  send: (message: DevicePermissionMessage) => void,
) => {
  /** By partition. */
  const handlers = new Map<string, DevicePermissionHandler>();

  const forSession =
    (session: string): SetDevicePermissionHandler =>
    (handler) => {
      if (handler === null) {
        handlers.delete(session);
      } else if (typeof handler === "function") {
        handlers.set(session, handler);
      } else {
        throw new TypeError("Must pass null or function");
      }
      send({
        handle: handlers.has(session),
        session,
        type: "device_permission_handler",
      });
    };

  const hear = (check: IncomingDevicePermissionCheck) => {
    let granted = false;
    try {
      // An app's JavaScript may give any value, which Electron reads as a
      // boolean. A throw, the app's to see, and a handler cleared meanwhile
      // grant nothing.
      granted = Boolean(
        handlers.get(check.session)?.({
          ...kept(check.devices),
          origin: check.origin,
        }),
      );
    } finally {
      send({ ask: check.ask, granted, type: "device_permission_answer" });
    }
  };

  return { forSession, hear };
};

/** The one device `devices` is, as the handler has it. */
const kept = ({
  hid: [hid] = [],
  serial: [serial] = [],
  usb: [usb] = [],
}: IncomingDevicePermissionCheck["devices"]): Omit<
  DevicePermissionDetails,
  "origin"
> => {
  if (hid !== undefined) {
    return { device: hidDeviceKept(hid), deviceType: "hid" };
  } else if (serial !== undefined) {
    return { device: serialPortKept(serial), deviceType: "serial" };
  } else if (usb === undefined) {
    throw new Error("the engine asked about no device");
  } else {
    return { device: usbDevice(usb), deviceType: "usb" };
  }
};
