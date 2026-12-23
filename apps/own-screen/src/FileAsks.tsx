import type { FileChooserBody } from "@domicile-desktop/sdk/portal";
import { FileChooserMode } from "@domicile-desktop/sdk/portal";
import { FilePicker } from "@domicile-desktop/sdk-component-library/FilePicker";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { useFileChooser } from "@domicile-desktop/sdk-component-library/useFileChooser";
import { useEffect, useRef } from "react";

import { css } from "../styled-system/css";
import type { AppAnswer } from "./app-request";

type Props = {
  asker: string;
  body: FileChooserBody;
  folders: Folders;
  onAnswer: (answer: AppAnswer) => void;
};

/** Asks which files an application may open, or where it saves. */
export const FileAsks = ({ asker, body, folders, onAnswer }: Props) => {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  const request = useFileChooser({
    body,
    folders,
    onCancel: () => {
      onAnswer({ kind: "canceled" });
    },
    onChoose: ({ choices, currentFilter, paths }) => {
      onAnswer({
        choices: Object.fromEntries(choices),
        current_filter: currentFilter,
        kind: "file_chooser",
        paths,
      });
    },
  });
  return (
    <div className={pickerStyles}>
      <FilePicker
        ref={box}
        request={{
          ...request,
          subtitle:
            body.title === "" ? undefined : `In its own words: “${body.title}”`,
          title: titleFor(asker, body),
        }}
        scrim={false}
      />
    </div>
  );
};

/** What `body` wants, after the application's name. */
export const wantsOf = ({ directory, mode }: FileChooserBody): string => {
  switch (mode) {
    case FileChooserMode.Open:
      return directory ? "wants to use a folder" : "wants to open a file";
    case FileChooserMode.Save:
    case FileChooserMode.SaveFiles:
      return "wants to save a file";
  }
};

const titleFor = (
  asker: string,
  { directory, mode, multiple }: FileChooserBody,
): string => {
  switch (mode) {
    case FileChooserMode.Open: {
      if (directory) {
        return `Pick a folder for ${asker}`;
      } else {
        return multiple
          ? `Pick files for ${asker}`
          : `Pick a file for ${asker}`;
      }
    }
    case FileChooserMode.Save:
      return `Save a file from ${asker}`;
    case FileChooserMode.SaveFiles:
      return `Pick where ${asker} saves`;
  }
};

const pickerStyles = css({
  blockSize: "full",
  inlineSize: "full",
  position: "relative",
});
