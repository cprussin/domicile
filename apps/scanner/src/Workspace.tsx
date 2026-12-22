import type { ComponentProps } from "react";
import { useEffect, useState } from "react";

import { ArrangeView } from "./ArrangeView";
import type { Documents } from "./documents";
import { ScanView } from "./ScanView";
import type { Device, ScannerOption, ScannerService } from "./scanner-service";
import type { Arrange } from "./useArrange";
import { BusyKind, useScanSession } from "./useScanSession";

type Props = Omit<
  ComponentProps<typeof ScanView>,
  "copy" | "onArrange" | "pageCount" | "session"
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
        session.scan().catch((error: unknown) => {
          session.fail(error, "Can't scan");
        });
      }}
      onSettings={session.change}
      scanning={session.busy.kind !== BusyKind.Idle}
      settings={session.settings}
      thumbnails={thumbnails}
    />
  ) : (
    <ScanView
      {...scan}
      copy={desk.copyText}
      onArrange={() => {
        setArranging(true);
      }}
      pageCount={pageCount}
      session={session}
    />
  );
};
