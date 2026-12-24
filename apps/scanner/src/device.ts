// How a scanner is named and told from others of its kind.

import type { Device } from "./scanner-service";

/** The scanner's name, without a maker the model already says. */
export const deviceTitle = ({ model, vendor }: Device): string =>
  vendor === "" ||
  /^(?:noname|unknown)$/iu.test(vendor) ||
  model.toLowerCase().startsWith(vendor.toLowerCase())
    ? model
    : `${vendor} ${model}`;

/** Where the scanner is, as far as its SANE name tells. */
export const deviceWhere = ({ name }: Device): string => {
  if (
    /^(?:airscan|escl|net|epson2?:net|epsonds:net)|:https?:|\d+\.\d+\.\d+\.\d+/iu.test(
      name,
    )
  ) {
    return "On the network";
  } else if (/usb/iu.test(name)) {
    return "On USB";
  } else {
    return "On this computer";
  }
};
