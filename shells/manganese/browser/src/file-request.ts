// A page's file chooser request, parsed from the engine's event into the
// `FilePicker`'s `FileRequest`.
//
// The engine ships separately, so its mode string is external data (see
// `WEBVIEW_FILE_CHOOSER_MODES`). It is parsed only here, and unknown modes
// throw rather than show the wrong picker.

import { WEBVIEW_FILE_CHOOSER_MODES } from "@domicile-desktop/sdk/webview-element";
import type { FileRequest } from "@domicile-desktop/sdk-component-library/file-request";
import { ChooserMode } from "@domicile-desktop/sdk-component-library/file-request";
import { z } from "zod";

/**
 * Maps the engine's mode string to a {@link ChooserMode}. Throws on an unknown
 * mode, which a newer engine could send.
 */
const modeSchema = z.enum(WEBVIEW_FILE_CHOOSER_MODES).transform((mode) => {
  switch (mode) {
    case "open": {
      return ChooserMode.Open;
    }
    case "open-multiple": {
      return ChooserMode.OpenMultiple;
    }
    case "open-folder": {
      return ChooserMode.OpenFolder;
    }
    case "upload-folder": {
      return ChooserMode.UploadFolder;
    }
    case "save": {
      return ChooserMode.Save;
    }
  }
});

/**
 * Reads the engine's start folder: `""` and an engine without the attribute
 * both mean the home.
 */
const folderSchema = z
  .string()
  .optional()
  .transform((folder) => (folder === "" ? undefined : folder));

/**
 * Reads the host that asked: `""` and `file://`, for a page with none, and an
 * engine without the attribute all name none.
 */
const siteSchema = z
  .string()
  .optional()
  .transform((origin) => {
    const host = origin === undefined ? "" : (URL.parse(origin)?.host ?? "");
    return host === "" ? undefined : host;
  });

/** The kinds of file to switch between, or `undefined` when there are none. */
const filtersOf = (
  types: readonly DomicileFileType[] | undefined,
): FileRequest["filters"] =>
  types === undefined || types.length === 0 ? undefined : types;

/** The `FileRequest` for a page's file chooser event, browsing `folders`. */
export const fileRequestOf = (
  event: DomicileFileChooserEvent,
  folders: FileRequest["folders"],
): FileRequest => ({
  accept: event.accept,
  cancel: () => {
    event.cancel();
  },
  choose: (paths) => {
    event.choose(paths);
  },
  currentFolder: folderSchema.parse(event.currentFolder),
  filters: filtersOf(event.types?.()),
  folders,
  home: event.home,
  mode: modeSchema.parse(event.mode),
  site: siteSchema.parse(event.origin),
  suggestedName: event.suggestedName,
});
