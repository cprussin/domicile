import type { ComponentProps } from "react";
import { useEffect, useState } from "react";

import { ArrangeView } from "./ArrangeView";
import type { Documents } from "./documents";
import { buttonsOf } from "./driver";
import type { Preset } from "./presets";
import { DOCUMENT_PRESET, PHOTOS_PRESET } from "./presets";
import { ScanView } from "./ScanView";
import type { Device, ScannerOption, ScannerService } from "./scanner-service";
import type { Settings } from "./settings";
import type { Arrange } from "./useArrange";
import { findHeading, useKeptFocus } from "./useKeptFocus";
import { useScanButton } from "./useScanButton";
import { BusyKind, useScanSession } from "./useScanSession";

type Props = Omit<
  ComponentProps<typeof ScanView>,
  | "chooseCardData"
  | "chooseProfile"
  | "copy"
  | "onArrange"
  | "onScan"
  | "pageCount"
  | "session"
> &
  Pick<
    ComponentProps<typeof ArrangeView>,
    | "chooser"
    | "desk"
    | "faxCommand"
    | "folder"
    | "maker"
    | "onFaxCommand"
    | "onFolder"
    | "onNewScan"
    | "onSaved"
    | "thumbnails"
  > & {
    arrange: Arrange;
    device: Device;
    opened: readonly ScannerOption[];
    service: ScannerService;
    /** Keeps documents for the next time the app opens. */
    onUnsaved: (documents: Documents) => void;
  };

/** One scanner, and the pages scanned: either being set up or arranged. */
export const Workspace = ({
  arrange,
  chooser,
  desk,
  faxCommand,
  folder,
  maker,
  onFaxCommand,
  onFolder,
  onNewScan,
  onSaved,
  onUnsaved,
  opened,
  thumbnails,
  ...scan
}: Props) => {
  const session = useScanSession({
    onPage: arrange.addPage,
    opened,
    service: scan.service,
  });
  const [arranging, setArranging] = useState(false);
  useKeptFocus([arranging], findHeading);
  const pageCount = arrange.documents.reduce(
    (count, { pages }) => count + pages.length,
    0,
  );
  const { documents, isSaved } = arrange;
  const { keepUnsaved } = session.settings.save;
  useEffect(() => {
    onUnsaved(keepUnsaved ? documents.filter(({ id }) => !isSaved(id)) : []);
  }, [documents, isSaved, keepUnsaved, onUnsaved]);

  const goBack = () => {
    setArranging(false);
  };

  /** Scans, then shows the pages. A scan that needs the user is shown. */
  const scanPages = async (preset?: Preset) => {
    if (session.needsUser) {
      goBack();
    }
    if (await session.scan(preset)) {
      setArranging(true);
    }
  };
  const start = (preset?: Preset) => {
    scanPages(preset).catch((error: unknown) => {
      session.fail(error, "Can't scan");
    });
  };

  const { button } = session.settings;
  useScanButton({
    onFailure: (error) => {
      session.fail(error, "Can't read the scanner's button");
    },
    onPress: () => {
      start(BUTTON_PRESETS[button]);
    },
    refresh: session.refresh,
    watching:
      button !== "nothing" &&
      session.busy.kind === BusyKind.Idle &&
      buttonsOf(session.options).length > 0,
  });
  return arranging ? (
    <ArrangeView
      arrange={arrange}
      chooser={chooser}
      desk={desk}
      failure={session.failure}
      faxCommand={faxCommand}
      files={scan.files}
      folder={folder}
      maker={maker}
      onBack={goBack}
      onDismiss={session.dismiss}
      onFaxCommand={onFaxCommand}
      onFolder={onFolder}
      onNewScan={() => {
        goBack();
        onNewScan();
      }}
      onSaved={onSaved}
      onScanMore={() => {
        start();
      }}
      onSettings={session.change}
      scanning={session.busy.kind !== BusyKind.Idle}
      settings={session.settings}
      thumbnails={thumbnails}
    />
  ) : (
    <ScanView
      {...scan}
      chooseCardData={chooser.openCardData}
      chooseProfile={chooser.openProfile}
      copy={desk.copyText}
      onArrange={() => {
        setArranging(true);
      }}
      onScan={() => {
        start();
      }}
      pageCount={pageCount}
      session={session}
    />
  );
};

/** The preset the scanner's button scans by, or `undefined` for the chosen. */
const BUTTON_PRESETS: Record<Settings["button"], Preset | undefined> = {
  chosen: undefined,
  document: DOCUMENT_PRESET,
  nothing: undefined,
  photos: PHOTOS_PRESET,
};
