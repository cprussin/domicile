// How the service is told to make files, from the settings.

import type { Page } from "./documents";
import type { Making, PageToSave, Turns } from "./scanner-wire-types";
import type { SaveSettings } from "./settings";

export const makingFor = (save: SaveSettings): Making => ({
  archive: save.archive,
  author: save.author,
  color_space: save.colorSpace,
  compression: save.compression,
  deep: save.deep,
  embed_profile: save.embedProfile,
  format: save.format,
  language: readsText(save) ? save.language : undefined,
  paper: save.paper,
  // PDF/A forbids one.
  password: save.archive ? "" : save.password,
  quality: save.quality,
  shrink: save.shrink,
  title: save.title,
});

/** Whether text is read, which only some formats can hold. */
export const readsText = ({
  format,
  readText,
}: Pick<SaveSettings, "format" | "readText">): boolean =>
  format === "text" || (readText && format === "pdf");

export const pageToSave = ({ dpi, path, turned }: Page): PageToSave => ({
  dpi,
  path,
  turns: TURNS[turned],
});

/** Quarter turns by their number. */
export const TURNS: readonly [Turns, Turns, Turns, Turns] = [
  "none",
  "right",
  "half",
  "left",
];
