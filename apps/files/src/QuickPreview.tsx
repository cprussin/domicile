import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import type { KeyboardEvent } from "react";

import type { Entry } from "./entry";
import type { FileAct } from "./file-act";
import type { FilesService } from "./files-service";
import type { Previews } from "./InsideView";
import { InsideView } from "./InsideView";
import { OpenWith } from "./OpenWith";

/** Which way each arrow, and each vim-style key, goes through the files. */
const STEPS: Partial<Record<string, -1 | 1>> = {
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -1,
  h: -1,
  j: 1,
  k: -1,
  l: 1,
};

type Props = {
  /** The file shown, or `undefined` when closed. */
  entry: Entry | undefined;
  onClose: () => void;
  /** Runs once it is gone. It leaves the focus nowhere. */
  onClosed: () => void;
  onOpen: FileAct["onOpen"];
  onStep: (by: -1 | 1) => void;
  previews: Previews;
  service: Pick<FilesService, "openers">;
};

/** A file large, over the others. The arrows go on to the next. */
export const QuickPreview = ({
  entry,
  onClose,
  onClosed,
  onOpen,
  onStep,
  previews,
  service,
}: Props) => (
  <div
    // On the way down: the dialog keeps the arrows from coming back up.
    onKeyDownCapture={(event) => {
      if (!isTakenBy(event)) {
        const by =
          event.ctrlKey || event.altKey || event.metaKey
            ? undefined
            : STEPS[event.key];
        if (by !== undefined) {
          event.preventDefault();
          onStep(by);
        } else if (event.key === " " || event.key === "q") {
          event.preventDefault();
          onClose();
        }
      }
    }}
  >
    <ModalDialog
      footer={
        entry !== undefined && entry.was === undefined ? (
          <OpenWith
            entry={entry}
            key={entry.path}
            onOpen={onOpen}
            service={service}
          />
        ) : undefined
      }
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          onClosed();
        }
      }}
      open={entry !== undefined}
      returnFocus={false}
      size="xl"
      title={entry?.name}
    >
      {entry !== undefined && (
        <InsideView entry={entry} key={entry.path} large previews={previews} />
      )}
    </ModalDialog>
  </div>
);

/** Whether what has the focus takes `event`'s key itself. */
const isTakenBy = (event: KeyboardEvent): boolean =>
  // A key in the dialog comes twice: React hears it on the body and on the
  // dialog's own portal, whose parent it takes to be this.
  event.defaultPrevented ||
  (event.target instanceof Element &&
    (event.target.closest("audio, video, footer, [role=menu]") !== null ||
      (event.key === " " && event.target.closest("button") !== null)));
