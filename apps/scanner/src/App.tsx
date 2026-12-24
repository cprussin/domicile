import type { ToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { createToastManager } from "@domicile-desktop/sdk-component-library/Toaster";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Point } from "./boxes";
import { ChooseScanner } from "./ChooseScanner";
import type { Desk } from "./desk";
import type { Documents } from "./documents";
import { pagesOf } from "./documents";
import type { FileChooser } from "./file-chooser";
import type { PageFiles } from "./page-files";
import type { Preset } from "./presets";
import { SavedToaster, tellSaved } from "./SavedToaster";
import type { PageMaker, ScannerService } from "./scanner-service";
import type { Store } from "./store";
import type { Color } from "./tone-picker";
import { useArrange } from "./useArrange";
import { findHeading, useKeptFocus } from "./useKeptFocus";
import { ScannersKind, useScanners } from "./useScanners";
import { useThumbnails } from "./useThumbnails";
import { Workspace } from "./Workspace";

type Props = {
  service: ScannerService;
  /** Works on pages while `service` scans. */
  maker: PageMaker;
  chooser: FileChooser;
  files: PageFiles;
  store: Store;
  readColor: (bytes: Uint8Array, spot: Point) => Promise<Color>;
  desk: Desk;
};

/** The Scanner app: choose a scanner, scan with it, and save the pages. */
export const App = ({
  chooser,
  desk,
  files,
  maker,
  readColor,
  service,
  store,
}: Props) => {
  const { look, open, scanners } = useScanners(service, store);
  // Asked for by the user, rather than opened as the app starts.
  const [asked, setAsked] = useState(false);
  useKeptFocus(
    [asked ? scanners.kind : undefined],
    // With no scanner there is no heading, but a button that looks again.
    () => findHeading() ?? document.querySelector<HTMLElement>("main button"),
  );
  const lookAgain = () => {
    setAsked(true);
    look();
  };
  const [presets, setPresets] = useState(() => store.presets.read());
  const [folder, setFolder] = useState(() => store.folder.read());
  const [toasts] = useState<ToastManager>(createToastManager);
  const [faxCommand, setFaxCommand] = useState(() => store.fax.read());
  const [unsaved] = useState(() => store.unsaved?.read() ?? []);
  const arrange = useArrange(unsaved);
  const keepUnsaved = useCallback(
    (documents: Documents) => {
      store.unsaved?.write(documents);
    },
    [store],
  );
  useEffect(() => {
    if (store.unsaved !== undefined) {
      maker
        .tidy(pagesOf(unsaved).map(({ path }) => path))
        .catch((error: unknown) => {
          // biome-ignore lint/suspicious/noConsole: old pages take room, no more
          console.error("cannot delete old pages", error);
        });
    }
  }, [maker, store, unsaved]);
  const thumbnails = useThumbnails({
    maker,
    onFailure: useCallback((error: unknown) => {
      // biome-ignore lint/suspicious/noConsole: the page stays gray, and opening it says why
      console.error("cannot show a page", error);
    }, []),
    pages: useMemo(() => pagesOf(arrange.documents), [arrange.documents]),
  });
  const onOwnPresets = useCallback(
    (next: Preset[]) => {
      store.presets.write(next);
      setPresets(next);
    },
    [store],
  );

  return (
    <>
      {scanners.kind === ScannersKind.Open ? (
        <Workspace
          arrange={arrange}
          chooser={chooser}
          desk={desk}
          device={scanners.device}
          faxCommand={faxCommand}
          files={files}
          folder={folder}
          key={scanners.device.name}
          maker={maker}
          onFaxCommand={(command) => {
            store.fax.write(command);
            setFaxCommand(command);
          }}
          onFolder={(next) => {
            store.folder.write(next);
            setFolder(next);
          }}
          onNewScan={() => {
            thumbnails.clear();
            const pages = arrange.clear();
            maker.remove(pages).catch((error: unknown) => {
              // biome-ignore lint/suspicious/noConsole: the pages are not shown again
              console.error("cannot delete the pages discarded", error);
            });
          }}
          onOtherScanner={lookAgain}
          onOwnPresets={onOwnPresets}
          onSaved={(saved) => {
            tellSaved(toasts, saved);
          }}
          onUnsaved={keepUnsaved}
          opened={scanners.options}
          ownPresets={presets}
          readColor={readColor}
          service={service}
          thumbnails={thumbnails}
        />
      ) : (
        <ChooseScanner
          onLook={lookAgain}
          onOpen={(device) => {
            setAsked(true);
            open(device);
          }}
          scanners={scanners}
        />
      )}
      <SavedToaster
        manager={toasts}
        open={(path) => {
          desk.open(path).catch((error: unknown) => {
            // biome-ignore lint/suspicious/noConsole: said below
            console.error(`cannot open ${path}`, error);
            toasts.add({
              data: { first: path, one: false },
              title: "No app opened it",
            });
          });
        }}
      />
    </>
  );
};
