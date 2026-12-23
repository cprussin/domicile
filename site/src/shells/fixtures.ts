// A gallery with one of each kind of shell, for the tests of its pages.

import type { GalleryIndex } from "@domicile-desktop/shell-gallery/gallery-index";

export const GALLERY: GalleryIndex = {
  held: [
    {
      name: "Harbor",
      package: "harbor-shell",
      slug: "harbor",
      version: "2.5.0",
      why: "asks for more: files",
    },
  ],
  shells: [
    {
      about: "A dock on the left and a calm view.",
      commit: "c0ffee1234567890c0ffee1234567890c0ffee12",
      integrity: "sha512-aa",
      layouts: ["floating"],
      license: "MIT",
      name: "Harbor",
      package: "harbor-shell",
      permissions: ["screen", "sound", "not-yet-known"],
      pictures: {
        dark: "https://media.domicile-desktop.com/1/harbor-dark.png",
        light: "https://media.domicile-desktop.com/2/harbor-light.png",
      },
      published: "2026-12-20T10:00:00.000Z",
      read: "2.1.0",
      repository: "https://github.com/harbor-desktop/harbor-shell",
      slug: "harbor",
      version: "2.4.0",
    },
  ],
  takenDown: [
    {
      name: "Magpie",
      package: "magpie",
      slug: "magpie",
      why: "It sent what people copied to its maker.",
    },
  ],
};
