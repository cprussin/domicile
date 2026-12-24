import { describe, expect, it } from "bun:test";

import { deviceTitle, deviceWhere } from "./device";

const device = (over: { model?: string; name?: string; vendor?: string }) => ({
  kind: "flatbed scanner",
  model: "",
  name: "",
  vendor: "",
  ...over,
});

describe(deviceTitle, () => {
  it.each([
    ["Epson", "ET-3760", "Epson ET-3760"],
    ["EPSON", "Epson ET-3760", "Epson ET-3760"],
    ["Noname", "frontend-tester", "frontend-tester"],
    ["", "printer.local", "printer.local"],
  ])("joins %s and %s", (vendor, model, title) => {
    expect(deviceTitle(device({ model, vendor }))).toBe(title);
  });
});

describe(deviceWhere, () => {
  it.each([
    ["airscan:e0:EPSON ET-3760 Series", "On the network"],
    ["epson2:net:192.168.1.9", "On the network"],
    ["genesys:libusb:001:004", "On USB"],
    ["test:0", "On this computer"],
  ])("places %s", (name, where) => {
    expect(deviceWhere(device({ name }))).toBe(where);
  });
});
