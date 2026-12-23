import { z } from "zod";

import { plainText } from "./plain-text";

/** The longest name the buttons fit, in characters. */
const NAME_FITS = 24;

const shortened = (name: string): string => {
  const characters = [...name];
  return characters.length > NAME_FITS
    ? `${characters.slice(0, NAME_FITS).join("").trimEnd()}…`
    : name;
};

/** A shell's name, which its author chose, as a page here shows it. */
export const shellNameSchema = z
  .string()
  .transform((name) => shortened(plainText(name)));
