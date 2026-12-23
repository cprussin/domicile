import type { FileChooserBody } from "@domicile-desktop/sdk/portal";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { useFileChooser } from "@domicile-desktop/sdk-component-library/useFileChooser";

import { css } from "../styled-system/css";
import type { AppAnswer } from "./app-request";
import { Picker } from "./Picker";

type Props = {
  asker: string;
  body: FileChooserBody;
  folders: Folders;
  onAnswer: (answer: AppAnswer) => void;
  /** What the user told Domicile to run. */
  shell: string;
};

/** Asks for the folder a shell may read from then on. */
export const FolderAsks = ({
  asker,
  body,
  folders,
  onAnswer,
  shell,
}: Props) => {
  const request = useFileChooser({
    body,
    folders,
    onCancel: () => {
      onAnswer({ kind: "canceled" });
    },
    onChoose: ({ paths }) => {
      onAnswer({ choices: {}, kind: "file_chooser", paths });
    },
  });
  return (
    <Picker
      request={{
        ...request,
        acceptLabel: ([path]) =>
          path === undefined ? "Use this folder" : `Use ${named(path)}`,
        cancelLabel: "Don't allow",
        subtitle: (
          <>
            {body.title !== "" && (
              <span className={lineStyles}>
                {asker} says: “{body.title}”
              </span>
            )}
            <span className={lineStyles}>
              {asker} will see only what's in the folder you pick. It comes from{" "}
              {shell}.
            </span>
          </>
        ),
        // The whole home takes the `files` permission. The compositor refuses
        // it too.
        takes: ([path]) => path !== undefined && !isIn(body.home, path),
        title: `Pick a folder for ${asker}`,
      }}
    />
  );
};

/** Whether `path` is `folder` or in it. */
const isIn = (path: string, folder: string): boolean =>
  `${path}/`.startsWith(folder === "/" ? folder : `${folder}/`);

/** What the button calls the folder at `path`. */
const named = (path: string): string => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.length > LONGEST ? `${name.slice(0, LONGEST - 1)}…` : name;
};

/** The longest name that fits on the button. */
const LONGEST = 24;

const lineStyles = css({ display: "block", truncate: true });
