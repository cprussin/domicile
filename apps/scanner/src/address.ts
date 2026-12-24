// A network scanner named by its address, for one that isn't found by itself.

import type { Device } from "./scanner-service";

/**
 * The scanner at `address`, such as `192.168.1.20` or `printer.local`, over
 * eSCL, which network scanners speak. `undefined` if it is no address.
 */
export const scannerAt = (address: string): Device | undefined => {
  const host = address
    .trim()
    .replace(/^https?:\/\//iu, "")
    .replace(/\/.*$/u, "");
  return /^(?:[\w.-]+|\[[\da-f:]+\])(?::\d+)?$/iu.test(host)
    ? {
        kind: "network scanner",
        model: host,
        // How sane-airscan takes a scanner it did not find.
        name: `airscan:escl:${host.replaceAll(":", "_")}:http://${host}/eSCL/`,
        vendor: "",
      }
    : undefined;
};
