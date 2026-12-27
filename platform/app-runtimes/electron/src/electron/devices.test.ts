import { describe, expect, it } from "bun:test";

import { hidDevice, usbDevice } from "./devices.ts";

const COLLECTION = {
  feature_reports: [],
  input_reports: [],
  output_reports: [],
  type: 1,
  usage: 6,
  usage_page: 12,
};
const HID = {
  collections: [],
  id: "hid-1",
  name: "Pad",
  product_id: 2,
  vendor_id: 1,
};
const ITEM = {
  has_null: true,
  has_preferred_state: false,
  is_absolute: true,
  is_array: false,
  is_buffered_bytes: true,
  is_constant: false,
  is_linear: true,
  is_range: true,
  is_volatile: false,
  logical_maximum: 2,
  logical_minimum: 1,
  physical_maximum: 4,
  physical_minimum: 3,
  report_count: 5,
  report_size: 6,
  // Current -1, luminous intensity -2, mass 1, time -3, temperature 2 and
  // length 8.
  unit: 0x0e_f2_d1_81,
  unit_exponent: 0xf,
  usages: [0x9_00_01, 0x9_00_03],
  wrap: true,
};

describe(hidDevice, () => {
  it("has its serial number or its guid", () => {
    expect(hidDevice({ ...HID, guid: "g" })).toEqual({
      collections: [],
      deviceId: "hid-1",
      guid: "g",
      name: "Pad",
      productId: 2,
      vendorId: 1,
    });
    const lasting = hidDevice({ ...HID, serial_number: "s" });
    expect(lasting).toMatchObject({ serialNumber: "s" });
    expect(lasting).not.toHaveProperty("guid");
  });

  it("has its collections in those they are in", () => {
    const { collections } = hidDevice({
      ...HID,
      collections: [
        { ...COLLECTION, usage: 1 },
        { ...COLLECTION, parent: 0, usage: 2 },
        { ...COLLECTION, parent: 1, usage: 3 },
        { ...COLLECTION, usage: 4 },
      ],
    });
    const described = {
      children: [] as object[],
      collectionType: 1,
      featureReports: [],
      inputReports: [],
      outputReports: [],
      usagePage: 12,
    };
    expect(collections).toEqual([
      {
        ...described,
        children: [
          {
            ...described,
            children: [{ ...described, usage: 3 }],
            usage: 2,
          },
        ],
        usage: 1,
      },
      { ...described, usage: 4 },
    ]);
  });

  it("has its reports as WebHID says them", () => {
    const { collections } = hidDevice({
      ...HID,
      collections: [
        {
          ...COLLECTION,
          input_reports: [
            {
              id: 5,
              items: [
                ITEM,
                { ...ITEM, is_range: false, unit: 7, usages: [0x1_00_04] },
              ],
            },
          ],
        },
      ],
    });
    const described = {
      hasNull: true,
      hasPreferredState: false,
      isAbsolute: true,
      isArray: false,
      isBufferedBytes: true,
      isConstant: false,
      isLinear: true,
      isVolatile: false,
      logicalMaximum: 2,
      logicalMinimum: 1,
      physicalMaximum: 4,
      physicalMinimum: 3,
      reportCount: 5,
      reportSize: 6,
      unitExponent: -1,
      wrap: true,
    };
    expect(collections).toMatchObject([
      {
        featureReports: [],
        inputReports: [
          {
            items: [
              {
                ...described,
                isRange: true,
                unitFactorCurrentExponent: -1,
                unitFactorLengthExponent: 8,
                unitFactorLuminousIntensityExponent: -2,
                unitFactorMassExponent: 1,
                unitFactorTemperatureExponent: 2,
                unitFactorTimeExponent: -3,
                unitSystem: "si-linear",
                usageMaximum: 0x9_00_03,
                usageMinimum: 0x9_00_01,
              },
              {
                ...described,
                isRange: false,
                unitFactorLengthExponent: 0,
                unitSystem: "reserved",
                usages: [0x1_00_04],
              },
            ],
            reportId: 5,
          },
        ],
      },
    ]);
  });
});

describe(usbDevice, () => {
  const USB = {
    active_configuration: 0,
    configurations: [],
    device_class: 1,
    device_protocol: 1,
    device_subclass: 1,
    device_version_major: 1,
    device_version_minor: 1,
    device_version_subminor: 1,
    id: "usb-1",
    product_id: 2,
    product_name: "",
    usb_version_major: 1,
    usb_version_minor: 1,
    usb_version_subminor: 1,
    vendor_id: 1,
  };
  const alternate = (setting: number) => ({
    endpoints: [
      { inbound: true, number: 1, packet_size: 64, type: "bulk" as const },
    ],
    interface_class: 2,
    interface_protocol: 3,
    interface_subclass: 4,
    name: "Data",
    setting,
  });
  const described = (alternateSetting: number) => ({
    alternateSetting,
    endpoints: [
      {
        direction: "in",
        endpointNumber: 1,
        packetSize: 64,
        type: "bulk" as const,
      },
    ],
    interfaceClass: 2,
    interfaceName: "Data",
    interfaceProtocol: 3,
    interfaceSubclass: 4,
  });

  it("has a null configuration when none is active", () => {
    for (const configurations of [
      [],
      [{ interfaces: [], name: "", value: 0 }],
    ]) {
      expect(usbDevice({ ...USB, configurations })).toMatchObject({
        configuration: null,
      });
    }
  });

  it("has each configuration's last interface, as Electron", () => {
    const device = usbDevice({
      ...USB,
      active_configuration: 2,
      configurations: [
        { interfaces: [], name: "Idle", value: 1 },
        {
          interfaces: [
            { alternates: [], number: 0 },
            { alternates: [alternate(0), alternate(1)], number: 1 },
          ],
          name: "Main",
          value: 2,
        },
      ],
    });
    const active = {
      configurationName: "Main",
      configurationValue: 2,
      interfaces: {
        alternate: described(0),
        alternates: [described(0), described(1)],
        interfaceNumber: 1,
      },
    };
    expect(device).not.toHaveProperty("configuration");
    expect(device.configurations).toEqual([
      { configurationName: "Idle", configurationValue: 1 },
      { ...active, configuration: active },
    ]);
  });
});
