// What `FilePicker` asks for and how it answers, independent of who asked.

import type { ReactNode } from "react";

import type { Folders } from "./folders";

/** The kind of file chooser. */
export enum ChooserMode {
  Open,
  OpenMultiple,
  OpenFolder,
  /** A folder whose every file, in folders too, goes to `site`. */
  UploadFolder,
  Save,
  /** Picks the folder to save several files in. */
  SaveInFolder,
}

/** A named group of accepted extensions, such as "Images". */
export type FileFilter = {
  /** Lowercase and without the dot. */
  extensions: readonly string[];
  name: string;
};

/**
 * A pending file chooser request and its callbacks.
 *
 * Answers are absolute paths.
 */
export type FileRequest = {
  /** Accepted extensions, lowercase and without the dot; empty accepts any. */
  accept: readonly string[];
  /**
   * The confirm button's label, which can name the paths it would answer with;
   * one for `mode` if unset.
   */
  acceptLabel?: string | ((paths: readonly string[]) => string) | undefined;
  cancel: () => void;
  /** The cancel button's label; "Cancel" if unset. */
  cancelLabel?: string | undefined;
  /** `filter` is the index in `filters` in use, if any. */
  choose: (paths: readonly string[], filter?: number | undefined) => void;
  /** Shown beside the buttons, such as an application's extra questions. */
  controls?: ReactNode | undefined;
  /** The index in `filters` to start with; the first if unset. */
  currentFilter?: number | undefined;
  /** The absolute folder to start in; the home if unset. */
  currentFolder?: string | undefined;
  /**
   * Groups the user switches between, in place of `accept`. `currentFilter`
   * applies until another is picked.
   */
  filters?: readonly FileFilter[] | undefined;
  /** The absolute home directory. */
  home: string;
  /** The folders browsed, listed, watched and created in. */
  folders: Folders;
  mode: ChooserMode;
  /** Who an `UploadFolder` goes to, such as `example.com`, if it is known. */
  site?: string | undefined;
  /** A line under the title, such as an application's own words. */
  subtitle?: ReactNode | undefined;
  /** The suggested file name for a save; `""` otherwise. */
  suggestedName: string;
  /** Whether these paths may be chosen; any may if unset. */
  takes?: ((paths: readonly string[]) => boolean) | undefined;
  /** The dialog's title; one for `mode` if unset. */
  title?: string | undefined;
};
