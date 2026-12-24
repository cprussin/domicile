// The page that arranges the pages scanned, for the tests, on its own: drawing
// the page that scans first takes longer than most of them.

import { mock } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useMemo, useState } from "react";

import { ArrangeView } from "./ArrangeView";
import type { Documents } from "./documents";
import { pagesOf } from "./documents";
import { fakeChooser, fakeDesk } from "./fake-app";
import { fakeService } from "./fake-scanner";
import type { PageFiles } from "./page-files";
import type { SavedFile, ScannerService } from "./scanner-service";
import { DOCUMENT } from "./settings";
import { useArrange } from "./useArrange";
import { useThumbnails } from "./useThumbnails";

/** A page scanned. */
export const SCANNED = {
  dpi: 300,
  height: 200,
  path: "/pages/scanned.png",
  turned: 0 as const,
  width: 200,
};

/** The view, with documents of so many pages each. */
export const renderArrange = (
  sizes: readonly number[],
  over: Partial<ScannerService> = {},
) => {
  const given = {
    chooser: fakeChooser(),
    desk: fakeDesk(),
    onFolder: mock((_folder: string) => undefined),
    onSaved: mock((_files: readonly SavedFile[]) => undefined),
    service: fakeService(over),
  };
  render(<Arranged {...given} documents={documentsOf(sizes)} />);
  return { ...given, user: userEvent.setup() };
};

const documentsOf = (sizes: readonly number[]): Documents =>
  sizes.map((size, document) => ({
    id: `document-${String(document)}`,
    pages: Array.from({ length: size }, (_, page) => ({
      ...SCANNED,
      id: `page-${String(document)}-${String(page)}`,
    })),
  }));

type Props = Omit<ReturnType<typeof renderArrange>, "user"> & {
  documents: Documents;
};

const Arranged = ({ documents, service, ...given }: Props) => {
  const arrange = useArrange(documents);
  const [settings, setSettings] = useState(DOCUMENT);
  const thumbnails = useThumbnails({
    maker: service,
    onFailure: fail,
    pages: useMemo(() => pagesOf(arrange.documents), [arrange.documents]),
  });
  return (
    <ArrangeView
      {...given}
      arrange={arrange}
      failure={undefined}
      faxCommand=""
      files={FILES}
      folder={undefined}
      keepUnsaved={{ on: true, onChange: nothing }}
      maker={service}
      onBack={nothing}
      onDismiss={nothing}
      onFaxCommand={nothing}
      onNewScan={nothing}
      onScanMore={nothing}
      onSettings={(changed) => {
        setSettings((before) => ({ ...before, ...changed }));
      }}
      scanning={false}
      settings={settings}
      thumbnails={thumbnails}
    />
  );
};

const FILES: PageFiles = {
  read: () => Promise.resolve(Ok(new Uint8Array([1]))),
};

const nothing = () => undefined;

const fail = (error: unknown) => {
  throw error;
};
