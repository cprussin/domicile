import { z } from "zod";

import { plainText } from "./plain-text";

/** The longest name the buttons fit, in characters. */
const NAME_FITS = 24;

/** `text`, cut to what `fits`, in characters. */
export const shortened = (text: string, fits: number): string => {
  const characters = [...text];
  return characters.length > fits
    ? `${characters.slice(0, fits).join("").trimEnd()}…`
    : text;
};

/** A shell's name, which its author chose, as a page here shows it. */
export const shellNameSchema = z
  .string()
  .transform((name) => shortened(plainText(name), NAME_FITS));
