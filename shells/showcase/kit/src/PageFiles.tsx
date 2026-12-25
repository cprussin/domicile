// The file picker a page's `<input type="file">` or download opens.

import { useFileRequest } from "@domicile-desktop/manganese-browser/useFileRequest";
import { ModalFilePicker } from "@domicile-desktop/manganese-portal-dialog/ModalFilePicker";
import { desktopFolders } from "@domicile-desktop/sdk-component-library/folders";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useMemo } from "react";

type Props = {
  view: HTMLWebViewElement | null;
  /** The display to open it on. */
  screen: string | undefined;
};

/** Drawn with the portal dialogs' stylesheet, which the shell loads. */
export const PageFiles = ({ screen, view }: Props) => {
  const { files } = useDomicile();
  const folders = useMemo(() => desktopFolders(files), [files]);
  const request = useFileRequest(view, folders);
  return request === undefined ? undefined : (
    <ModalFilePicker
      key={request.serial}
      presence={{ onOpenChangeComplete: () => undefined, open: true }}
      request={request}
      screen={screen}
    />
  );
};
