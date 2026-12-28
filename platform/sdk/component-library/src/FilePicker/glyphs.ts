// The icons of files and of the user's folders.

import { DesktopIcon } from "@phosphor-icons/react/dist/ssr/Desktop";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr/DownloadSimple";
import { FileIcon } from "@phosphor-icons/react/dist/ssr/File";
import { FileAudioIcon } from "@phosphor-icons/react/dist/ssr/FileAudio";
import { FileCodeIcon } from "@phosphor-icons/react/dist/ssr/FileCode";
import { FileDashedIcon } from "@phosphor-icons/react/dist/ssr/FileDashed";
import { FileImageIcon } from "@phosphor-icons/react/dist/ssr/FileImage";
import { FilePdfIcon } from "@phosphor-icons/react/dist/ssr/FilePdf";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { FileVideoIcon } from "@phosphor-icons/react/dist/ssr/FileVideo";
import { FileZipIcon } from "@phosphor-icons/react/dist/ssr/FileZip";
import { FilmStripIcon } from "@phosphor-icons/react/dist/ssr/FilmStrip";
import type { FolderIcon } from "@phosphor-icons/react/dist/ssr/Folder";
import { ImageIcon } from "@phosphor-icons/react/dist/ssr/Image";
import { MusicNotesIcon } from "@phosphor-icons/react/dist/ssr/MusicNotes";
import { UsersIcon } from "@phosphor-icons/react/dist/ssr/Users";

import { FileKind } from "./file-kind";
import { UserFolder } from "./user-folders";

/** Each user folder's sidebar icon. */
export const USER_FOLDER_GLYPHS: Record<UserFolder, typeof FolderIcon> = {
  [UserFolder.Desktop]: DesktopIcon,
  [UserFolder.Documents]: FileTextIcon,
  [UserFolder.Downloads]: DownloadSimpleIcon,
  [UserFolder.Music]: MusicNotesIcon,
  [UserFolder.Pictures]: ImageIcon,
  [UserFolder.Public]: UsersIcon,
  [UserFolder.Templates]: FileDashedIcon,
  [UserFolder.Videos]: FilmStripIcon,
};

/** The icon of a file of `kind`. */
export const fileGlyphOf = (kind: FileKind): typeof FileIcon => {
  switch (kind) {
    case FileKind.Archive: {
      return FileZipIcon;
    }
    case FileKind.Audio: {
      return FileAudioIcon;
    }
    case FileKind.Code: {
      return FileCodeIcon;
    }
    case FileKind.Document: {
      return FileTextIcon;
    }
    case FileKind.Image: {
      return FileImageIcon;
    }
    case FileKind.Pdf: {
      return FilePdfIcon;
    }
    case FileKind.Video: {
      return FileVideoIcon;
    }
    case FileKind.Other: {
      return FileIcon;
    }
  }
};
