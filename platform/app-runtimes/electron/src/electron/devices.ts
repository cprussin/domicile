// The engine's HID, USB and serial devices, as Electron hands them to an app.

import type { z } from "zod";
import type { devicesSchema } from "../engine-wire-schemas.ts";

type Devices = z.infer<typeof devicesSchema>;
type HidDevice = NonNullable<Devices["hid"]>[number];
type HidCollection = HidDevice["collections"][number];
type HidReport = HidCollection["input_reports"][number];
type SerialPort = NonNullable<Devices["serial"]>[number];
type UsbDevice = NonNullable<Devices["usb"]>[number];
type UsbConfiguration = UsbDevice["configurations"][number];
type UsbInterface = UsbConfiguration["interfaces"][number];

/** Electron's `HIDDevice` as a device permission handler has it. */
export const hidDeviceKept = (device: HidDevice) => ({
  collections: collectionsIn(device.collections, undefined),
  name: device.name,
  productId: device.product_id,
  vendorId: device.vendor_id,
  // One of the two, as in Electron.
  ...(device.serial_number === undefined
    ? { guid: device.guid }
    : { serialNumber: device.serial_number }),
});

/** Electron's `HIDDevice`. */
export const hidDevice = (device: HidDevice) => ({
  ...hidDeviceKept(device),
  deviceId: device.id,
});

/** The collections right in the one at `parent`, or the top ones. */
const collectionsIn = (
  all: readonly HidCollection[],
  parent: number | undefined,
): object[] =>
  all.flatMap((collection, place) =>
    collection.parent === parent
      ? [
          {
            children: collectionsIn(all, place),
            collectionType: collection.type,
            featureReports: collection.feature_reports.map(hidReport),
            inputReports: collection.input_reports.map(hidReport),
            outputReports: collection.output_reports.map(hidReport),
            usage: collection.usage,
            usagePage: collection.usage_page,
          },
        ]
      : [],
  );

const hidReport = ({ id, items }: HidReport) => ({
  items: items.map((item) => ({
    hasNull: item.has_null,
    hasPreferredState: item.has_preferred_state,
    isAbsolute: item.is_absolute,
    isArray: item.is_array,
    isBufferedBytes: item.is_buffered_bytes,
    isConstant: item.is_constant,
    isLinear: item.is_linear,
    isRange: item.is_range,
    isVolatile: item.is_volatile,
    logicalMaximum: item.logical_maximum,
    logicalMinimum: item.logical_minimum,
    physicalMaximum: item.physical_maximum,
    physicalMinimum: item.physical_minimum,
    reportCount: item.report_count,
    reportSize: item.report_size,
    unitExponent: exponent(item.unit_exponent),
    unitFactorCurrentExponent: exponent(item.unit >> 20),
    unitFactorLengthExponent: exponent(item.unit >> 4),
    unitFactorLuminousIntensityExponent: exponent(item.unit >> 24),
    unitFactorMassExponent: exponent(item.unit >> 8),
    unitFactorTemperatureExponent: exponent(item.unit >> 16),
    unitFactorTimeExponent: exponent(item.unit >> 12),
    unitSystem: UNIT_SYSTEMS[item.unit & 0xf] ?? "reserved",
    wrap: item.wrap,
    ...(item.is_range
      ? { usageMaximum: item.usages[1], usageMinimum: item.usages[0] }
      : { usages: item.usages }),
  })),
  reportId: id,
});

/** The four bits HID packs an exponent in, from -7 to 8 as Electron reads. */
const exponent = (packed: number) => {
  const bits = packed & 0xf;
  return bits > 8 ? bits - 16 : bits;
};

const UNIT_SYSTEMS: Readonly<Record<number, string>> = {
  0: "none",
  1: "si-linear",
  2: "si-rotation",
  3: "english-linear",
  4: "english-rotation",
  15: "vendor-defined",
};

/** Electron's `SerialPort`, whose USB ids are decimal text. */
export const serialPort = (port: SerialPort) => ({
  portId: port.id,
  portName: port.name,
  ...(port.display_name === undefined
    ? {}
    : { displayName: port.display_name }),
  ...(port.product_id === undefined
    ? {}
    : { productId: String(port.product_id) }),
  ...(port.serial_number === undefined
    ? {}
    : { serialNumber: port.serial_number }),
  ...(port.vendor_id === undefined ? {} : { vendorId: String(port.vendor_id) }),
});

/** The port as Electron's device permission handler has it: named otherwise. */
export const serialPortKept = (port: SerialPort) => ({
  name: port.display_name,
  ...(port.bluetooth_path === undefined
    ? {
        product_id: port.product_id,
        serial_number: port.serial_number,
        vendor_id: port.vendor_id,
      }
    : { bluetooth_device_path: port.bluetooth_path }),
});

/** Electron's `USBDevice`. */
export const usbDevice = (device: UsbDevice) => {
  const active = device.configurations.some(
    ({ value }) => value !== 0 && value === device.active_configuration,
  );
  return {
    configurations: device.configurations.map((configuration) => {
      const described = usbConfiguration(configuration);
      return active && configuration.value === device.active_configuration
        ? { ...described, configuration: described }
        : described;
    }),
    deviceClass: device.device_class,
    deviceId: device.id,
    deviceProtocol: device.device_protocol,
    deviceSubclass: device.device_subclass,
    deviceVersionMajor: device.device_version_major,
    deviceVersionMinor: device.device_version_minor,
    deviceVersionSubminor: device.device_version_subminor,
    productId: device.product_id,
    productName: device.product_name,
    usbVersionMajor: device.usb_version_major,
    usbVersionMinor: device.usb_version_minor,
    usbVersionSubminor: device.usb_version_subminor,
    vendorId: device.vendor_id,
    ...(active ? {} : { configuration: null }),
    ...(device.manufacturer_name === undefined
      ? {}
      : { manufacturerName: device.manufacturer_name }),
    ...(device.serial_number === undefined
      ? {}
      : { serialNumber: device.serial_number }),
  };
};

/** Electron gives a configuration's last interface alone, and not in a list. */
const usbConfiguration = ({ interfaces, name, value }: UsbConfiguration) => {
  const last = interfaces.at(-1);
  return {
    configurationName: name,
    configurationValue: value,
    ...(last === undefined ? {} : { interfaces: usbInterface(last) }),
  };
};

const usbInterface = (from: UsbInterface) => {
  const alternates = from.alternates.map((alternate) => ({
    alternateSetting: alternate.setting,
    endpoints: alternate.endpoints.map((endpoint) => ({
      direction: endpoint.inbound ? "in" : "out",
      endpointNumber: endpoint.number,
      packetSize: endpoint.packet_size,
      type: endpoint.type,
    })),
    interfaceClass: alternate.interface_class,
    interfaceName: alternate.name,
    interfaceProtocol: alternate.interface_protocol,
    interfaceSubclass: alternate.interface_subclass,
  }));
  const alternate = alternates.find(
    ({ alternateSetting }) => alternateSetting === 0,
  );
  return {
    alternates,
    interfaceNumber: from.number,
    ...(alternate === undefined ? {} : { alternate }),
  };
};
