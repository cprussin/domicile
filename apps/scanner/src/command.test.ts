import { describe, expect, it } from "bun:test";

import { scanCommand } from "./command";
import { testScanner } from "./fake-scanner";

describe(scanCommand, () => {
  it("says the area by its corner and size, and leaves out what can't be set", () => {
    const command = scanCommand("test:0", testScanner());
    expect(command).toStartWith("scanimage -d test:0 --mode=Gray --depth=8 ");
    expect(command).toContain("-l 0 -t 0 -x 80 -y 100");
    expect(command).not.toContain("three-pass");
    expect(command).not.toContain("gamma-table");
  });

  it("quotes for the shell", () => {
    const named = testScanner()
      .filter(({ name }) => name === "mode")
      .map((option) => ({ ...option, name: "my mode; x" }));
    expect(scanCommand("test:0", named)).toContain(" '--my mode; x=Gray' ");
    expect(scanCommand("epson: it's", [])).toBe(
      String.raw`scanimage -d 'epson: it'\''s' --format=png -o scan.png`,
    );
  });
});
