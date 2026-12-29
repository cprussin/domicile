import { describe, expect, test } from "bun:test";

import { parsePictures, pictureStem, picturesOf } from "./pictures";

const taken = {
  dark: "5891b5b522d5df08",
  light: "0123456789abcdef",
};

test("a picture is named for its shell's package, which has no slash in it", () => {
  expect(pictureStem("harbor-shell")).toBe("gallery-harbor-shell");
  expect(pictureStem("@harbor/shell")).toBe("gallery-harbor~shell");
});

test("a shell's pictures are served under their hashes", () => {
  const pictures = parsePictures({ "@harbor/shell": taken });
  expect(picturesOf("@harbor/shell", pictures)).toEqual({
    dark: "https://media.domicile-desktop.com/5891b5b522d5df08/gallery-harbor~shell-dark.png",
    light:
      "https://media.domicile-desktop.com/0123456789abcdef/gallery-harbor~shell-light.png",
  });
});

test("a shell with none taken yet has none", () => {
  expect(picturesOf("harbor-shell", parsePictures({}))).toBeUndefined();
});

describe("refuses", () => {
  test.each([
    ["a hash that is an address", { ...taken, dark: "../../evil" }],
    ["a missing mode", { dark: taken.dark }],
    ["anything else", { ...taken, dim: taken.dark }],
  ])("%s", (_name, pictures) => {
    expect(() => parsePictures({ harbor: pictures })).toThrow();
  });
});
