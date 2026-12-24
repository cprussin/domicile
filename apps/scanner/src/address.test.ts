import { describe, expect, it } from "bun:test";

import { scannerAt } from "./address";

describe(scannerAt, () => {
  it.each([
    ["192.168.1.20", "airscan:escl:192.168.1.20:http://192.168.1.20/eSCL/"],
    [
      " http://printer.local/ ",
      "airscan:escl:printer.local:http://printer.local/eSCL/",
    ],
    ["printer:8080", "airscan:escl:printer_8080:http://printer:8080/eSCL/"],
    ["[fe80::1]", "airscan:escl:[fe80__1]:http://[fe80::1]/eSCL/"],
  ])("names the scanner at %s", (address, name) => {
    expect(scannerAt(address)?.name).toBe(name);
  });

  it("takes no address with spaces, or none", () => {
    expect(scannerAt("my printer")).toBeUndefined();
    expect(scannerAt("")).toBeUndefined();
  });
});
