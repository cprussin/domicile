import { describe, expect, it } from "bun:test";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import type { Keymaps } from "@domicile-desktop/sdk/keymap-choice";

import { hostKeymaps } from "./host-keymaps";

/** Let the page's promises settle. */
const settled = () => new Promise((done) => setTimeout(done, 0));

const DVORAK: Keymaps = {
  active: "dvp",
  keymaps: [{ description: "English (programmer Dvorak)", name: "dvp" }],
};

describe("hostKeymaps", () => {
  it("hears the keymaps until the watch stops", async () => {
    const fake = new FakeDesktop();
    const keymaps = fakeListening<Keymaps>();
    fake.answer("keyboard.keymaps", keymaps.answer);
    const heard: Keymaps[] = [];
    const stop = hostKeymaps(fake.domicile).watch((said) => {
      heard.push(said);
    });
    keymaps.say(DVORAK);
    await settled();

    stop();
    await settled();

    expect(heard).toStrictEqual([DVORAK]);
    expect(keymaps.stopped).toBe(true);
  });
});
