import { describe, expect, it } from "bun:test";

import attestations from "../fixtures/vite-8.0.0-attestations.json";
import { UNKNOWN } from "./publisher";
import { pinnedPublisher, publisherIn } from "./shell-publisher";

const INTEGRITY =
  "sha512-fPGaRNj9Zytaf8LEiBhY7Z6ijnFKdzU/+mL8EFBaKr7Vw1/FWcTBAMW0wLPJAGMPX38ZPVCVgLceWiEqeoqL2Q==";

const installed = (entry: readonly unknown[]) => ({
  lock: JSON.stringify({ packages: { vite: entry } }),
  manifest: '{"dependencies":{"vite":"^8.0.0"}}',
});

const unasked = () => Promise.reject(new Error("npm was asked"));

describe("the publisher of an installed shell", () => {
  it("is who signed the files the lockfile names", async () => {
    const vite = installed(["vite@8.0.0", "", {}, INTEGRITY]);
    expect(
      await publisherIn(vite, () => Promise.resolve(attestations)),
    ).toMatchObject({
      project: { repository: "https://github.com/vitejs/vite" },
    });
  });

  it("is unknown, without telling npm, for one from another registry", async () => {
    const vite = installed([
      "vite@8.0.0",
      "https://npm.example.com/vite.tgz",
      {},
      INTEGRITY,
    ]);
    expect(await publisherIn(vite, unasked)).toEqual(UNKNOWN);
  });

  it("isn't looked for when the user named an address", async () => {
    const vite = installed(["vite@github:vitejs/vite#1a2b3c4", {}, "vite"]);
    expect(await publisherIn(vite, unasked)).toBeUndefined();
  });
});

describe("the publisher of a pinned shell", () => {
  const vite = installed(["vite@8.0.0", "", {}, INTEGRITY]);

  it("is the one kept with it", async () => {
    const pin = { ...vite, publisher: UNKNOWN };
    expect(await pinnedPublisher(pin, unasked)).toEqual(UNKNOWN);
  });

  it("is looked up when none was kept", async () => {
    expect(
      await pinnedPublisher(vite, () => Promise.resolve(attestations)),
    ).toMatchObject({
      project: { repository: "https://github.com/vitejs/vite" },
    });
  });

  it("stops an update when npm can't say", async () => {
    await expect(pinnedPublisher(vite, unasked)).rejects.toThrow(
      "npm was asked",
    );
  });
});
