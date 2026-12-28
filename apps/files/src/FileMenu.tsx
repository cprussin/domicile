import type { Point } from "@domicile-desktop/sdk-component-library/ContextMenu";
import { ContextMenu } from "@domicile-desktop/sdk-component-library/ContextMenu";

import type { Entry } from "./entry";
import { EntryKind } from "./entry";
import type { FilesService } from "./files-service";
import { useOpeners } from "./useOpeners";

/** What the menu does. */
export type MenuAct = {
  /** Makes a zip of what is picked. */
  onCompress: () => void;
  onCopy: () => void;
  onCopyPath: () => void;
  onCut: () => void;
  onDeleteForever: () => void;
  /** Unpacks the zip picked. */
  onExtract: () => void;
  onNewFolder: () => void;
  /** Opens what is picked, or one file in the app with the id `app`. */
  onOpen: (app?: string) => void;
  /** Pins the folder picked to the sidebar, or unpins it. */
  onPin: () => void;
  onPaste: () => void;
  onPreview: () => void;
  onPutBack: () => void;
  onRename: () => void;
  /** Opens a terminal in the folder picked, or in the one shown. */
  onTerminal: () => void;
  /** Goes to the folder a file is in. */
  onReveal: () => void;
  onTrash: () => void;
};

type Props = {
  act: MenuAct;
  at: Point;
  /** What it is of, or `undefined` for the folder shown. */
  entry: Entry | undefined;
  /** Whether the place shown is no folder the file is in, such as Recent. */
  gathered: boolean;
  /** Once it is gone, and the focus is back where it was. */
  onClosed: () => void;
  onClose: () => void;
  open: boolean;
  /** Whether there are files to paste. */
  pastes: boolean;
  /** How many files are picked. */
  picked: number;
  /** Whether the folder picked is pinned, or `undefined` if it can't be. */
  pinned: boolean | undefined;
  service: Pick<FilesService, "openers">;
};

/** A right click's menu, for what is picked or the folder shown. */
export const FileMenu = ({
  at,
  entry,
  onClose,
  onClosed,
  open,
  ...items
}: Props) => (
  <ContextMenu
    at={at}
    label={
      entry === undefined
        ? "Actions for this folder"
        : `Actions for ${entry.name}`
    }
    onOpenChange={(opens) => {
      if (!opens) {
        onClose();
      }
    }}
    onOpenChangeComplete={(opens) => {
      if (!opens) {
        onClosed();
      }
    }}
    open={open}
  >
    {entry === undefined ? (
      <FolderItems act={items.act} pastes={items.pastes} />
    ) : (
      <EntryItems {...items} entry={entry} />
    )}
  </ContextMenu>
);

const FolderItems = ({ act, pastes }: Pick<Props, "act" | "pastes">) => (
  <>
    <ContextMenu.Item onClick={act.onNewFolder} shortcut="Ctrl+Shift+N">
      New folder
    </ContextMenu.Item>
    <ContextMenu.Item
      disabled={!pastes}
      onClick={act.onPaste}
      shortcut="Ctrl+V"
    >
      Paste
    </ContextMenu.Item>
    <ContextMenu.Separator />
    <ContextMenu.Item onClick={act.onTerminal}>
      Open in terminal
    </ContextMenu.Item>
  </>
);

type EntryItemsProps = Pick<
  Props,
  "act" | "gathered" | "picked" | "pinned" | "service"
> & {
  entry: Entry;
};

const EntryItems = ({
  act,
  entry,
  gathered,
  picked,
  pinned,
  service,
}: EntryItemsProps) =>
  entry.was === undefined ? (
    <>
      <ContextMenu.Item
        onClick={() => {
          act.onOpen();
        }}
        shortcut="Enter"
      >
        Open
      </ContextMenu.Item>
      {picked === 1 && entry.kind === EntryKind.File && (
        <OpenWithItems act={act} entry={entry} service={service} />
      )}
      {picked === 1 && entry.kind === EntryKind.Folder && (
        <ContextMenu.Item onClick={act.onTerminal}>
          Open in terminal
        </ContextMenu.Item>
      )}
      {pinned !== undefined && (
        <ContextMenu.Item onClick={act.onPin}>
          {pinned ? "Unpin from sidebar" : "Pin to sidebar"}
        </ContextMenu.Item>
      )}
      {picked === 1 && (
        <ContextMenu.Item onClick={act.onPreview} shortcut="Space">
          Preview
        </ContextMenu.Item>
      )}
      {picked === 1 && gathered && (
        <ContextMenu.Item onClick={act.onReveal}>
          Show in folder
        </ContextMenu.Item>
      )}
      <ContextMenu.Separator />
      <ContextMenu.Item onClick={act.onCut} shortcut="Ctrl+X">
        Cut
      </ContextMenu.Item>
      <ContextMenu.Item onClick={act.onCopy} shortcut="Ctrl+C">
        Copy
      </ContextMenu.Item>
      <ContextMenu.Item onClick={act.onCopyPath}>Copy path</ContextMenu.Item>
      {picked === 1 && (
        <ContextMenu.Item onClick={act.onRename} shortcut="F2">
          Rename
        </ContextMenu.Item>
      )}
      {picked === 1 && isZip(entry) && (
        <ContextMenu.Item onClick={act.onExtract}>Extract</ContextMenu.Item>
      )}
      {!gathered && (
        <ContextMenu.Item onClick={act.onCompress}>Compress</ContextMenu.Item>
      )}
      <ContextMenu.Separator />
      <ContextMenu.Item onClick={act.onTrash} shortcut="Delete">
        Move to trash
      </ContextMenu.Item>
    </>
  ) : (
    <>
      <ContextMenu.Item onClick={act.onPutBack}>Put back</ContextMenu.Item>
      <ContextMenu.Separator />
      <ContextMenu.Item onClick={act.onDeleteForever} shortcut="Delete">
        Delete forever
      </ContextMenu.Item>
    </>
  );

const OpenWithItems = ({
  act,
  entry,
  service,
}: Pick<EntryItemsProps, "act" | "entry" | "service">) => {
  const { apps } = useOpeners(service, entry.path);
  return (
    <ContextMenu.Submenu disabled={apps.length === 0} label="Open with">
      {apps.map(({ id, name }) => (
        <ContextMenu.Item
          key={id}
          onClick={() => {
            act.onOpen(id);
          }}
        >
          {name}
        </ContextMenu.Item>
      ))}
    </ContextMenu.Submenu>
  );
};

const isZip = ({ kind, name }: Entry): boolean =>
  kind === EntryKind.File && name.toLowerCase().endsWith(".zip");
