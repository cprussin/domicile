import { expect, it } from "bun:test";

import seeds from "@sigstore/tuf/seeds.json";

import trustedRoot from "./trusted-root.json";

const TARGET = "trusted_root.json";

// Who may sign for a package changes about once a year. Copy the new list over
// `trusted-root.json` when an update of `@sigstore/tuf` fails this.
it("trusts who Sigstore says to", () => {
  const { targets } = seeds["https://tuf-repo-cdn.sigstore.dev"];
  expect(trustedRoot as unknown).toEqual(
    JSON.parse(Buffer.from(targets[TARGET], "base64").toString()),
  );
});
