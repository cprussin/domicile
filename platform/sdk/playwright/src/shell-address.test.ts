import { describe, expect, it } from "bun:test";

import { isShellAddress } from "./shell-address.ts";

describe("isShellAddress", () => {
  it.each(["domicile://shell/", "domicile://shell-0a/?kind=a"])(
    "takes %s for the shell's",
    (url) => {
      expect(isShellAddress(url)).toBe(true);
    },
  );

  it.each(["domicile://app-0a/", "domicile://shells/", "https://shell/"])(
    "takes %s for another page's",
    (url) => {
      expect(isShellAddress(url)).toBe(false);
    },
  );
});
