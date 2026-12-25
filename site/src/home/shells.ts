// Desktops made on Domicile, as the Build chapter shows them: each a shell,
// captured on the real engine. The photograph in them is Ansel Adams' "The
// Tetons and the Snake River" for the National Park Service, in the public
// domain.

import { tryAt } from "../desk/showcase-names";
import atlas from "./shells/atlas.webp";
import nightjar from "./shells/nightjar.webp";
import stipple from "./shells/stipple.webp";

/**
 * A desktop to show: its name, what it's like, a picture of it, and where it
 * runs for a visitor to try, if it does.
 */
export type Shell = {
  name: string;
  pitch: string;
  picture: string;
  tryAt?: string;
};

/** A bundled picture's URL, as Next or Bun imports it. */
const url = (image: string | { readonly src: string }): string =>
  typeof image === "string" ? image : image.src;

/** The showcase desktops, after Manganese. */
export const SHOWCASE: readonly Shell[] = [
  {
    name: "Stipple",
    picture: url(stipple),
    pitch: "Two colors. Every app and web page, drawn in black and white dots.",
    tryAt: tryAt("stipple"),
  },
  {
    name: "Nightjar",
    picture: url(nightjar),
    pitch:
      "The whole desktop is one terminal, and you run it from a command line.",
    tryAt: tryAt("nightjar"),
  },
  {
    name: "Atlas",
    picture: url(atlas),
    pitch:
      "Your windows live on one big map. They stay where you put them, and you travel.",
    tryAt: tryAt("atlas"),
  },
];
