// Generated from `platform/media/scanner/wire/scanner.schema.json` by
// `platform/sdk/core/codegen/generate-wire.ts`. Do not edit. Change
// `platform/media/scanner/src/wire.rs`, write its schema afresh (see
// `tests/scanner_schema.rs` there) and run `bun run generate` in
// `platform/sdk/core`.
//
// What the Scanner app asks `domicile-scanner`, as the service reads it.
// Types only: the service checks each request.

/**
 * A box on a page, in shares of its width and height, turned about the
 * box's middle.
 */
export type Area = {
  /** Degrees clockwise. */
  angle: number;
  height: number;
  width: number;
  x: number;
  y: number;
};

/** What to do about a file that is there already. */
export type Clash = "replace" | "number" | "ask";

export type ColorSpace = "srgb" | "adobe_rgb" | "display_p3";

export type Colors = "color" | "gray" | "black_and_white";

/** How pixels are packed where nothing is lost. */
export type Compression =
  "none" | "zip" | "lzw" | "jbig2" | "fax" | "automatic";

/** A color that reads as paper. */
export type Dropout = "none" | "red" | "green" | "blue";

/** One file to make. */
export type FileToSave = {
  /** One, for a format that holds no more. */
  pages: readonly PageToSave[];
  /**
   * Where to save it. Only a name makes a file to hand to another app, in
   * a folder the service keeps.
   */
  path: string;
};

/** Stretches faded tones, each color by itself. */
export type Fix = "off" | "picture" | "paper";

export type Format =
  "pdf" | "jpeg" | "png" | "tiff" | "webp" | "pnm" | "postscript" | "text";

/** ICC's ways to fit colors into a smaller space. */
export type Intent = "perceptual" | "relative" | "absolute" | "saturation";

/** What turns black and white, from 0 to 1, and how light the middle is. */
export type Levels = {
  black: number;
  /** 1 leaves the middle; more lightens it. */
  gamma: number;
  white: number;
};

/** The tones of all the colors together, then of each. */
export type LevelsByColor = {
  all?: Levels | undefined;
  blue?: Levels | undefined;
  green?: Levels | undefined;
  red?: Levels | undefined;
};

/** How files are made. */
export type Making = {
  /** Makes a PDF that programs far in the future can open: PDF/A. */
  archive: boolean;
  author: string;
  color_space: ColorSpace;
  compression: Compression;
  /** Keeps 16 bits a sample, in a format that can. */
  deep: boolean;
  /** Whether the file says what its colors mean. */
  embed_profile: boolean;
  format: Format;
  /**
   * The language to read the text in, by Tesseract's name, or none to
   * leave it unread.
   */
  language?: string | null | undefined;
  paper: Paper;
  /** What a PDF asks for before it opens. Empty for nothing. */
  password: string;
  /** From 1 to 100, for pictures that lose detail to be smaller. */
  quality: number;
  shrink: Shrink;
  /** The file's own name, if empty. */
  title: string;
};

/** A page to put in a file. */
export type PageToSave = {
  dpi: number;
  path: string;
  turns: Turns;
};

/** The size of a PDF's pages. */
export type Paper = "letter" | "a4" | "scan";

/**
 * How to make a page from what the scanner sent. What is left out changes
 * nothing.
 */
export type Recipe = {
  area?: Area | undefined;
  /** In black and white, what is darker turns black, in percent. */
  black_below?: number | undefined;
  /** From -100 to 100, as `contrast` and `saturation` are. */
  brightness?: number | undefined;
  colors?: Colors | undefined;
  contrast?: number | undefined;
  /** Whether the file keeps 16 bits a sample. */
  deep?: boolean | undefined;
  /** In black and white, whether grays turn to dots. */
  dither?: boolean | undefined;
  /**
   * The printed dots an inch to blur away, such as a magazine's 133. 0
   * for none.
   */
  dots_per_inch?: number | undefined;
  /** The detail the page was scanned at, which sizes the filters. */
  dpi?: number | undefined;
  /** Lightens the shadow of a book's fold. */
  even_fold?: boolean | undefined;
  fix?: Fix | undefined;
  /** Evens out film grain. */
  grain?: number | undefined;
  /** Degrees. */
  hue?: number | undefined;
  /** What becomes of colors sRGB lacks. Only some profiles tell them apart. */
  intent?: Intent | undefined;
  /** The color that reads as paper in gray and in black and white. */
  leave_out?: Dropout | undefined;
  levels?: LevelsByColor | undefined;
  /** Whether the darkest the scanner sees turns black. */
  match_black?: boolean | undefined;
  mirror?: boolean | undefined;
  /** Whether light and dark change places, as a film negative needs. */
  negative?: boolean | undefined;
  /** The scanner's own colors, an ICC profile. sRGB's if unset. */
  profile?: string | null | undefined;
  saturation?: number | undefined;
  /** From 0 to 100, as `soften`, `specks` and `grain` are. */
  sharpen?: number | undefined;
  soften?: number | undefined;
  /** Removes specks. */
  specks?: number | undefined;
  /** Turned after it is cut out, and mirrored before it is turned. */
  turns?: Turns | undefined;
  /** Turns the dark gap round a page white. */
  whiten_edges?: boolean | undefined;
};

/**
 * A request from the app. Requests are answered in order, except
 * [`ScannerRequest::Cancel`], which stops the scan under way.
 */
export type ScannerRequest =
  | {
      type: "devices";
    }
  | {
      device: string;
      type: "open";
    }
  | {
      option: number;
      type: "set";
      value: Value;
    }
  | {
      option: number;
      type: "set_automatic";
    }
  | {
      option: number;
      type: "press";
    }
  | {
      type: "scan";
    }
  | {
      scan: number;
      type: "cancel";
    }
  | {
      type: "finish";
    }
  | {
      type: "close";
    }
  | {
      pages: readonly string[];
      type: "remove";
    }
  | {
      from: string;
      /**
       * The most pixels a side, for a preview. The page's own size if
       * unset.
       */
      longest?: number | null | undefined;
      recipe: Recipe;
      type: "develop";
    }
  | {
      dpi: number;
      from: string;
      type: "find_things";
    }
  | {
      dpi: number;
      from: string;
      type: "find_upright";
    }
  | {
      data: string;
      from: string;
      type: "find_card";
    }
  | {
      corners: readonly Spot[];
      data: string;
      from: string;
      type: "measure_card";
    }
  | {
      corners: readonly Spot[];
      data: string;
      from: string;
      name: string;
      type: "make_profile";
    }
  | {
      type: "profiles";
    }
  | {
      type: "refresh";
    }
  | {
      path: string;
      type: "add";
    }
  | {
      dpi: number;
      height: number;
      type: "blank";
      width: number;
    }
  | {
      making: Making;
      page: PageToSave;
      type: "prepare";
    }
  | {
      keep: readonly string[];
      type: "tidy";
    }
  | {
      clash: Clash;
      files: readonly FileToSave[];
      making: Making;
      type: "save";
    };

/** How far pages are shrunk. */
export type Shrink = "balanced" | "smallest" | "lossless" | "off";

/** A point on a page, in shares of its width and height. */
export type Spot = {
  x: number;
  y: number;
};

/** Quarter turns clockwise. */
export type Turns = "none" | "right" | "half" | "left";

export type Value =
  | {
      on: boolean;
      type: "switch";
    }
  | {
      type: "numbers";
      values: readonly number[];
    }
  | {
      text: string;
      type: "text";
    };
