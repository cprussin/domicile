// The app's say in whether a page may use a HID, USB or serial device,
// Electron's `session.setDevicePermissionHandler`. While a session has one, the
// engine asks it each time a page lists its devices, opens one or is told that
// one came, in place of what the app picked before. See "Sessions" in
// docs/architecture/ELECTRON-APPS.md.
//
// And its say in which USB interfaces WebUSB keeps from pages,
// `session.setUSBProtectedClassesHandler`.

import type { z } from "zod";
import type { electronEventSchema } from "../engine-wire-schemas.ts";
import type { ElectronRequest } from "../engine-wire-types.ts";
import { Priority, say } from "../journal.ts";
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

/** Electron's handler: which of `protectedClasses` pages may still not claim. */
export type USBProtectedClassesHandler = (details: {
  readonly protectedClasses: readonly string[];
}) => readonly string[];

/** What a session's handlers for its pages' devices are set through. */
export type DeviceHandlers = {
  readonly setDevicePermissionHandler: (
    handler: DevicePermissionHandler | null,
  ) => void;
  readonly setUSBProtectedClassesHandler: (
    handler: USBProtectedClassesHandler | null,
  ) => void;
};

/** A page about to use a device. */
export type IncomingDevicePermissionCheck = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "device_permission_check" }
>;

export type DevicePermissionMessage = Extract<
  ElectronRequest,
  {
    readonly type:
      | "device_permission_handler"
      | "device_permission_answer"
      | "usb_protected_classes";
  }
>;

/** What WebUSB keeps from pages, in the order the engine lists it. */
const USB_PROTECTED_CLASSES = [
  "audio",
  "hid",
  "mass-storage",
  "smart-card",
  "video",
  "audio-video",
  "wireless",
] as const;

/** The handlers of an app's sessions. `send` tells the engine of them. */
export const createDevicePermissions = (
  send: (message: DevicePermissionMessage) => void,
) => {
  /** By partition. */
  const handlers = new Map<string, DevicePermissionHandler>();

  const forSession = (session: string): DeviceHandlers => ({
    setDevicePermissionHandler: (handler) => {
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
    },
    setUSBProtectedClassesHandler: (handler) => {
      if (handler === null) {
        send({ session, type: "usb_protected_classes" });
      } else if (typeof handler === "function") {
        send({
          classes: protectedBy(handler),
          session,
          type: "usb_protected_classes",
        });
      } else {
        throw new TypeError("Must pass null or function");
      }
    },
  });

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

/**
 * What `handler` protects. Electron asks it each time a page uses WebUSB, always
 * about the same classes, and the engine can't wait for an app there, so it is
 * asked once, as it is set. As in Electron, one that throws, or gives anything
 * but strings, protects nothing, and names no class has are left out.
 */
const protectedBy = (handler: USBProtectedClassesHandler) => {
  let kept: unknown;
  try {
    kept = handler({ protectedClasses: [...USB_PROTECTED_CLASSES] });
  } catch (error) {
    say(
      Priority.Error,
      `electron-host: the app's USB protected classes handler threw: ${String(error)}`,
    );
  }
  return Array.isArray(kept) && kept.every((name) => typeof name === "string")
    ? USB_PROTECTED_CLASSES.filter((name) => kept.includes(name))
    : [];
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
