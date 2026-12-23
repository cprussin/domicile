import { expect, test } from "bun:test";

import { fakeRegistry, REPOSITORY } from "./fixtures/harbor";
import { readGallery } from "./gallery";
import { indexSchema } from "./gallery-index";
import type { Listing } from "./listing";

const harbor: Listing = {
  about: "A dock on the left and a calm view.",
  layouts: ["floating"],
  name: "Harbor",
  package: "harbor-shell",
  permissions: ["apps", "sound"],
  read: "2.4.0",
  repository: REPOSITORY,
};

test("shows each shell that passes, under its name", async () => {
  const index = await readGallery([harbor], fakeRegistry({ "2.4.0": {} }), {});
  expect(index.shells).toMatchObject([
    {
      about: harbor.about,
      layouts: ["floating"],
      name: "Harbor",
      package: "harbor-shell",
      read: "2.4.0",
      repository: REPOSITORY,
      slug: "harbor",
      version: "2.4.0",
    },
  ]);
  expect(index).toMatchObject({ held: [], takenDown: [] });
});

test("says what is held, and why", async () => {
  const index = await readGallery(
    [harbor],
    fakeRegistry({ "2.4.0": {}, "2.5.0": { provenance: undefined } }),
    {},
  );
  expect(index.shells.map(({ version }) => version)).toEqual(["2.4.0"]);
  expect(index.held).toMatchObject([
    { name: "Harbor", package: "harbor-shell", version: "2.5.0" },
  ]);
});

test("says why a shell was taken down, and asks npm nothing", async () => {
  const index = await readGallery(
    [{ ...harbor, takenDown: "It copied passwords." }],
    {
      provenance: () => Promise.reject(new Error("asked")),
      published: () => Promise.reject(new Error("asked")),
      tarball: () => Promise.reject(new Error("asked")),
    },
    {},
  );
  expect(index).toEqual({
    held: [],
    shells: [],
    takenDown: [
      {
        name: "Harbor",
        package: "harbor-shell",
        slug: "harbor",
        why: "It copied passwords.",
      },
    ],
  });
});

test("writes an index its readers can read", async () => {
  const index = await readGallery([harbor], fakeRegistry({ "2.4.0": {} }), {});
  expect(indexSchema.parse(JSON.parse(JSON.stringify(index)))).toEqual(index);
});

test("shows a shell's pictures once they are taken", async () => {
  const index = await readGallery([harbor], fakeRegistry({ "2.4.0": {} }), {
    "harbor-shell": { dark: "5891b5b522d5df08", light: "0123456789abcdef" },
  });
  expect(index.shells[0]?.pictures?.dark).toEndWith(
    "/5891b5b522d5df08/gallery-harbor-shell-dark.png",
  );
});
