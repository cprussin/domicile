import { ChooserMode } from "@domicile-desktop/sdk-component-library/file-request";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";

import type { SiteFilesAnswer } from "./browser";
import { Picker } from "./Picker";
import { siteKind, siteName } from "./site-name";
import type { SiteFiles } from "./site-request";

type Props = {
  files: SiteFiles;
  folders: Folders;
  onAnswer: (answer: SiteFilesAnswer) => void;
  origin: string;
};

/** Asks which files a website gets, or where it saves one. */
export const SiteFileAsks = ({ files, folders, onAnswer, origin }: Props) => (
  <Picker
    request={{
      accept: files.accept,
      cancel: () => {
        onAnswer("cancel");
      },
      choose: (paths) => {
        onAnswer(paths);
      },
      currentFolder: files.folder === "" ? undefined : files.folder,
      filters:
        files.types === undefined || files.types.length === 0
          ? undefined
          : files.types,
      folders,
      home: files.home,
      mode: WORDS[files.mode].mode,
      site: siteName(origin),
      subtitle: WORDS[files.mode].means,
      suggestedName: files.suggestedName,
      title: `${WORDS[files.mode].title} ${siteName(origin)}`,
    }}
  />
);

/** Why Domicile asks, after "Domicile is asking". */
export const whySiteFiles = (origin: string, { mode }: SiteFiles): string =>
  `because ${siteKind(origin)} ${WORDS[mode].want}`;

type Words = {
  /** What an answer means, as a sentence. */
  means: string | undefined;
  mode: ChooserMode;
  /** The title, before "example.com". */
  title: string;
  /** What it wants, after "a website". */
  want: string;
};

const WORDS: Readonly<Record<SiteFiles["mode"], Words>> = {
  open: {
    means: "It gets a copy of the file you pick.",
    mode: ChooserMode.Open,
    title: "Pick a file for",
    want: "wants a file",
  },
  "open-folder": {
    means: "It gets a copy of everything in the folder you pick.",
    mode: ChooserMode.OpenFolder,
    title: "Pick a folder for",
    want: "wants a folder",
  },
  "open-multiple": {
    means: "It gets a copy of the files you pick.",
    mode: ChooserMode.OpenMultiple,
    title: "Pick files for",
    want: "wants some files",
  },
  save: {
    means: undefined,
    mode: ChooserMode.Save,
    title: "Save a file from",
    want: "wants to save a file",
  },
  "upload-folder": {
    means: "It gets a copy of everything in the folder you pick.",
    mode: ChooserMode.UploadFolder,
    title: "Upload a folder to",
    want: "wants to upload a folder",
  },
};
