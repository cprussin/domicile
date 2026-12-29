import { describe, expect, it } from "bun:test";
import { Ok, Some } from "@cprussin/option-result";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";

import { launching } from "./launch";

describe("launching", () => {
  it("opens the terminal the desk's config names", async () => {
    const fake = new FakeDesktop();
    fake.answer("apps.terminal", () => Ok(Some(["foot"])));
    launching(fake.domicile).terminal();
    await Bun.sleep(0);
    expect(fake.calls).toContainEqual(["processes.launch", ["foot"], "shell"]);
  });

  it("opens the home folder in a terminal when nothing else does", async () => {
    const fake = new FakeDesktop();
    fake.answer("apps.terminal", () => Ok(Some(["foot"])));
    fake.answer("apps.openers", () =>
      Ok({ contentType: "inode/directory", known: false, openers: [] }),
    );
    launching(fake.domicile).home();
    await Bun.sleep(0);
    await Bun.sleep(0);
    expect(fake.calls).toContainEqual(["processes.launch", ["foot"], "shell"]);
  });

  it("opens a typed address", () => {
    const fake = new FakeDesktop();
    launching(fake.domicile).web("nixos.org");
    expect(fake.calls).toContainEqual(["browser.open", "https://nixos.org"]);
  });
});
