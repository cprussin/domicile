import { ModalFilePicker } from "@domicile-desktop/manganese-portal-dialog/ModalFilePicker";
import type { PortalDialogProps } from "@domicile-desktop/manganese-portal-dialog/portal-dialog-props";
import type { Presence } from "@domicile-desktop/manganese-portal-dialog/presence";
import type {
  FileChooserBody,
  PortalAnswer,
  PortalKind,
} from "@domicile-desktop/sdk/portal";
import { PortalAnswer as Answer } from "@domicile-desktop/sdk/portal";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { useFileChooser } from "@domicile-desktop/sdk-component-library/useFileChooser";

/** {@link FileChooserDialog}, drawn for a {@link PortalKind.FileChooser} request. */
export const FileChooserPortalDialog = ({
  answer,
  asker,
  folders,
  presence,
  request,
  screen,
}: PortalDialogProps<PortalKind.FileChooser>) => (
  <FileChooserDialog
    answer={answer}
    asker={asker}
    body={request.body}
    folders={folders}
    presence={presence}
    screen={screen}
  />
);

type Props = {
  answer: (answer: PortalAnswer) => void;
  /** The name of the application that asks. */
  asker: string;
  body: FileChooserBody;
  folders: Folders;
  /** Whether it is up; see {@link Presence}. */
  presence: Presence;
  screen: string | undefined;
};

/**
 * An application's file chooser: the `FilePicker` over `screen`, or the
 * whole page, with the application's choices beside its buttons. Its box
 * takes the keyboard on open.
 */
export const FileChooserDialog = ({
  answer,
  asker,
  body,
  folders,
  presence,
  screen,
}: Props) => (
  <ModalFilePicker
    presence={presence}
    request={{
      ...useFileChooser({
        body,
        folders,
        onCancel: () => {
          answer(Answer.Canceled());
        },
        onChoose: (chosen) => {
          answer(Answer.FileChooser(chosen));
        },
      }),
      // The application words the title.
      subtitle: `${asker} asks`,
    }}
    screen={screen}
  />
);
