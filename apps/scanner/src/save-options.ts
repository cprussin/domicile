// The settings of the files the pages are made into, as rows.

import { FORMATS, holdsPages } from "./file-names";
import { readsText } from "./making";
import type { Choice, OptionRow } from "./option-row";
import { Control, Section } from "./option-row";
import type { SaveSettings } from "./settings";

const FILE = "File options";
const AUTOMATION = "Automation";

/** Whether pages not saved are there the next time the app opens. */
export type KeepUnsaved = { on: boolean; onChange: (on: boolean) => void };

/** The rows that do something for the format chosen. */
export const saveRows = (
  save: SaveSettings,
  change: (save: Partial<SaveSettings>) => void,
  keepUnsaved: KeepUnsaved,
): OptionRow[] => {
  const pick = <Key extends keyof SaveSettings>(
    key: Key,
    choices: readonly (Choice & { id: SaveSettings[Key] })[],
  ) =>
    Control.Pick({
      choices,
      onChange: (id) => {
        change({ [key]: id });
      },
      value: String(save[key]),
    });
  const onOff = (
    key: "archive" | "deep" | "embedProfile" | "oneFile" | "readText",
  ) =>
    Control.Switch(save[key], (on) => {
      change({ [key]: on });
    });
  const text = (key: "author" | "name" | "runAfter" | "title", empty: string) =>
    Control.Text(
      save[key],
      (value) => {
        change({ [key]: value });
      },
      empty,
    );
  const compressions = COMPRESSIONS[save.format];
  const isPdf = save.format === "pdf";
  const rows: (Omit<OptionRow, "section"> & { shown?: boolean })[] = [
    {
      control: pick("format", FORMAT_CHOICES),
      id: "format",
      title: "Format",
      words: "pdf jpeg png tiff webp pnm postscript text file type",
    },
    {
      control: text("name", "Scan"),
      fold: FILE,
      hint: "{date}, {time}, {number}, {first line}",
      id: "name",
      title: "Name new scans",
      words: "filename template",
    },
    {
      control: onOff("oneFile"),
      fold: FILE,
      id: "one-file",
      shown: holdsPages(save.format),
      title: "One file for all pages",
      words: "multipage",
    },
    {
      control: pick("shrink", SHRINKS),
      fold: FILE,
      hint: "Text stays sharp.",
      id: "shrink",
      shown: isPdf || save.format === "jpeg" || save.format === "postscript",
      title: "Make files smaller",
      words: "optimize compress reduce size mrc jbig2",
    },
    {
      control: Control.Slide({
        max: 100,
        min: 10,
        onChange: (quality) => {
          change({ quality });
        },
        step: 1,
        unit: "%",
        value: save.quality,
      }),
      fold: FILE,
      id: "quality",
      shown:
        save.format === "jpeg" ||
        ((isPdf || save.format === "postscript") && save.shrink !== "lossless"),
      title: "Quality",
      words: "jpeg compression size",
    },
    {
      control: pick("compression", compressions),
      fold: FILE,
      hint: "For what is kept without loss.",
      id: "compression",
      shown: compressions.length > 0,
      title: "Compression",
      words: "lzw deflate zip jbig2 ccitt g4 fax",
    },
    {
      control: onOff("archive"),
      fold: FILE,
      hint: "PDF/A, which will open decades from now.",
      id: "archive",
      shown: isPdf,
      title: "Keep for decades",
      words: "archive pdf/a",
    },
    {
      control: pick("paper", PAPERS),
      fold: FILE,
      id: "pdf-paper",
      shown: isPdf || save.format === "postscript",
      title: "Page size",
      words: "paper letter a4",
    },
    {
      control: text("title", "The file's name"),
      fold: FILE,
      id: "title",
      shown: isPdf,
      title: "Title",
      words: "metadata",
    },
    {
      control: text("author", "None"),
      fold: FILE,
      id: "author",
      shown: isPdf,
      title: "Author",
      words: "metadata",
    },
    {
      control: Control.Secret(save.password, (password) => {
        change({ password });
      }),
      disabled: save.archive,
      fold: FILE,
      hint: save.archive ? "PDF/A can't have one." : undefined,
      id: "password",
      shown: isPdf,
      title: "Password",
      words: "encrypt lock",
    },
    {
      control: onOff("deep"),
      fold: FILE,
      id: "save-deep",
      shown: ["png", "pnm", "tiff"].includes(save.format),
      title: "Save 16-bit color",
      words: "depth",
    },
    {
      control: pick("colorSpace", COLOR_SPACES),
      fold: FILE,
      id: "color-space",
      shown: save.format !== "text",
      title: "Save colors as",
      words: "icc working space srgb adobe display p3",
    },
    {
      control: onOff("embedProfile"),
      fold: FILE,
      id: "embed-profile",
      shown: ["jpeg", "pdf", "png", "tiff", "webp"].includes(save.format),
      title: "Put the color profile in the file",
      words: "icc embed",
    },
    {
      control: Control.Figure({
        max: 9999,
        min: 0,
        onChange: (firstNumber) => {
          change({ firstNumber });
        },
        step: 1,
        value: save.firstNumber,
      }),
      fold: FILE,
      id: "first-number",
      title: "First number",
      words: "counter",
    },
    {
      control: Control.Pick({
        choices: DIGITS,
        onChange: (digits) => {
          change({ digits: Number(digits) });
        },
        value: String(save.digits),
      }),
      fold: FILE,
      id: "digits",
      title: "Number style",
      words: "counter padding",
    },
    {
      control: pick("clash", CLASHES),
      fold: FILE,
      hint: "When saving several files.",
      id: "clash",
      title: "If a name is taken",
      words: "overwrite",
    },
    {
      control: onOff("readText"),
      fold: AUTOMATION,
      hint: "Makes it searchable. Done on this computer, never online.",
      id: "read-text",
      shown: isPdf,
      title: "Read the text on every page",
      words: "ocr recognize searchable",
    },
    {
      control: pick("language", LANGUAGES),
      fold: AUTOMATION,
      id: "language",
      shown: readsText(save),
      title: "Text is in",
      words: "language ocr",
    },
    {
      control: Control.Switch(keepUnsaved.on, keepUnsaved.onChange),
      fold: AUTOMATION,
      id: "keep-unsaved",
      title: "Keep unsaved pages if this closes",
      words: "recover restore crash",
    },
    {
      control: text("runAfter", "rclone copy --to drive:"),
      fold: AUTOMATION,
      hint: "The files' paths are added at the end.",
      id: "run-after",
      title: "Run after saving",
      words: "command script hook",
    },
  ];
  return rows
    .filter(({ shown = true }) => shown)
    .map(({ shown: _shown, ...row }) => ({ ...row, section: Section.Save }));
};

const FORMAT_CHOICES = Object.entries(FORMATS).map(([id, label]) => ({
  id: id as SaveSettings["format"],
  label: id === "text" ? "Text only" : label,
}));

const SHRINKS = [
  { id: "balanced", label: "Balanced" },
  { id: "smallest", label: "Smallest" },
  { id: "lossless", label: "Without loss" },
  { id: "off", label: "Off" },
] as const;

const COMPRESSION_NAMES: Record<SaveSettings["compression"], string> = {
  automatic: "Automatic",
  fax: "Fax G4",
  jbig2: "JBIG2",
  lzw: "LZW",
  none: "None",
  zip: "ZIP",
};

const compressions = (...ids: SaveSettings["compression"][]) =>
  ids.map((id) => ({ id, label: COMPRESSION_NAMES[id] }));

/** What each format can pack its pixels with. */
const COMPRESSIONS: Record<
  SaveSettings["format"],
  ReturnType<typeof compressions>
> = {
  jpeg: [],
  pdf: compressions("automatic", "none", "zip", "lzw", "jbig2", "fax"),
  png: [],
  pnm: [],
  postscript: [],
  text: [],
  tiff: compressions("automatic", "none", "zip", "lzw", "fax"),
  webp: [],
};

const PAPERS = [
  { id: "scan", label: "Same as the scan" },
  { id: "letter", label: "Letter" },
  { id: "a4", label: "A4" },
] as const;

const COLOR_SPACES = [
  { id: "srgb", label: "sRGB" },
  { id: "adobe_rgb", label: "Adobe RGB" },
  { id: "display_p3", label: "Display P3" },
] as const;

const DIGITS = [
  { id: "1", label: "1, 2, 3" },
  { id: "2", label: "01, 02, 03" },
  { id: "4", label: "0001, 0002" },
];

const CLASHES = [
  { id: "number", label: "Add a number" },
  { id: "ask", label: "Ask" },
  { id: "replace", label: "Replace" },
] as const;

/** Tesseract's names for the languages. */
const LANGUAGES = [
  { id: "eng", label: "English" },
  { id: "ara", label: "Arabic" },
  { id: "chi_sim", label: "Chinese (Simplified)" },
  { id: "chi_tra", label: "Chinese (Traditional)" },
  { id: "ces", label: "Czech" },
  { id: "dan", label: "Danish" },
  { id: "nld", label: "Dutch" },
  { id: "fin", label: "Finnish" },
  { id: "fra", label: "French" },
  { id: "deu", label: "German" },
  { id: "ell", label: "Greek" },
  { id: "heb", label: "Hebrew" },
  { id: "hin", label: "Hindi" },
  { id: "hun", label: "Hungarian" },
  { id: "ind", label: "Indonesian" },
  { id: "ita", label: "Italian" },
  { id: "jpn", label: "Japanese" },
  { id: "kor", label: "Korean" },
  { id: "nor", label: "Norwegian" },
  { id: "pol", label: "Polish" },
  { id: "por", label: "Portuguese" },
  { id: "ron", label: "Romanian" },
  { id: "rus", label: "Russian" },
  { id: "spa", label: "Spanish" },
  { id: "swe", label: "Swedish" },
  { id: "tha", label: "Thai" },
  { id: "tur", label: "Turkish" },
  { id: "ukr", label: "Ukrainian" },
  { id: "vie", label: "Vietnamese" },
];
