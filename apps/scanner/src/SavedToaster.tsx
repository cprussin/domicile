import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { ToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { Toaster } from "@domicile-desktop/sdk-component-library/Toaster";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { bytesText } from "./measure";
import { plural } from "./plural";
import type { SavedFile } from "./scanner-service";
import { folderOf, nameOf } from "./useSaving";

type Props = {
  manager: ToastManager;
  /** Opens a file or folder in the app for it. */
  open: (path: string) => void;
};

/** How long a toast stays, in milliseconds. */
const SHOWN_MS = 8000;

/** Says what was saved and where, and opens it. */
export const SavedToaster = ({ manager, open }: Props) => (
  <Toaster.Provider toastManager={manager}>
    <div className={cornerStyles}>
      <Toaster<{ first: string; one: boolean }> label="Saved files">
        {(toast) => (
          <div className={toastStyles}>
            <span className={iconStyles}>
              <CheckCircleIcon aria-hidden size={20} weight="bold" />
            </span>
            <div className={textStyles}>
              <span className={titleStyles}>
                <Toaster.Title>{toast.title}</Toaster.Title>
              </span>
              <span className={hintStyles}>
                <Toaster.Description>{toast.description}</Toaster.Description>
              </span>
              <div className={actionsStyles}>
                {toast.data?.one === true && (
                  <Button
                    onClick={() => {
                      open(toast.data?.first ?? "");
                    }}
                    size="sm"
                    variant="ghost"
                  >
                    Open
                  </Button>
                )}
                <Button
                  onClick={() => {
                    open(folderOf(toast.data?.first ?? ""));
                  }}
                  size="sm"
                  variant="ghost"
                >
                  Show in folder
                </Button>
              </div>
            </div>
          </div>
        )}
      </Toaster>
    </div>
  </Toaster.Provider>
);

/** Tells the user that `files` are saved. */
export const tellSaved = (
  manager: ToastManager,
  files: readonly SavedFile[],
): void => {
  const [first] = files;
  if (first !== undefined) {
    const one = files.length === 1;
    manager.add({
      data: { first: first.path, one },
      description: `${bytesText(files.reduce((all, { bytes }) => all + bytes, 0))}, in ${nameOf(folderOf(first.path))}`,
      timeout: SHOWN_MS,
      title: `Saved ${one ? nameOf(first.path) : plural(files.length, "file")}`,
    });
  }
};

const cornerStyles = css({
  inlineSize: 80,
  insetBlockStart: 4,
  insetInlineEnd: 4,
  maxInlineSize: "calc(100vw - {spacing.8})",
  position: "fixed",
  zIndex: "toast",
});

const toastStyles = flex({
  align: "start",
  gap: 3,
  paddingBlock: 3,
  paddingInline: 4,
});

const iconStyles = css({ color: "accent", display: "flex", flexShrink: 0 });

const textStyles = flex({
  direction: "column",
  flexGrow: 1,
  gap: 0.5,
  minInlineSize: 0,
});

/** In line with the text above, whatever the buttons' padding. */
const actionsStyles = flex({ gap: 1, marginInlineStart: -3 });

const titleStyles = css({
  color: "foreground",
  fontSize: "sm",
  fontWeight: "semibold",
  overflowWrap: "anywhere",
});

const hintStyles = css({ color: "muted", fontSize: "xs" });
