// The sizes a page can be cut to, in millimeters.

import type { Size } from "./driver";
import type { Paper } from "./settings";

const INCH = 25.4;

/** A paper's size, or `undefined` when it is found or drawn. */
export const paperSize = (paper: Paper): Size | undefined => {
  switch (paper) {
    case "letter": {
      return { height: 11 * INCH, width: 8.5 * INCH };
    }
    case "legal": {
      return { height: 14 * INCH, width: 8.5 * INCH };
    }
    case "a4": {
      return { height: 297, width: 210 };
    }
    case "a5": {
      return { height: 210, width: 148 };
    }
    case "photo_4x6": {
      return { height: 6 * INCH, width: 4 * INCH };
    }
    case "photo_5x7": {
      return { height: 7 * INCH, width: 5 * INCH };
    }
    case "card": {
      return { height: 2 * INCH, width: 3.5 * INCH };
    }
    case "find":
    case "whole":
    case "custom": {
      return undefined;
    }
  }
};
