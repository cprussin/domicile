// The downloads panel holding 30 finished downloads and one still going, which
// clearing leaves.

import { Downloads } from "@domicile-desktop/manganese-bar-module-downloads";
import { DownloadState } from "@domicile-desktop/sdk/desktop/downloads";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { DomicileProvider } from "@domicile-desktop/sdk-react/domicile-provider";

import { Bar } from "../Bar";

const DESKTOP = new FakeDesktop();
DESKTOP.set({
  downloads: {
    list: [
      ...Array.from({ length: 30 }, (_, index) => ({
        canRetry: false,
        id: index.toString(),
        offTheRecord: false,
        page: "https://example.com/",
        path: `/home/user/Downloads/report-${(index + 1).toString().padStart(2, "0")}.pdf`,
        receivedBytes: 1_000_000,
        state: DownloadState.Complete,
        totalBytes: 1_000_000,
        window: undefined,
      })),
      {
        canRetry: false,
        id: "going",
        offTheRecord: false,
        page: "https://example.com/",
        path: "/home/user/Downloads/backup.zip",
        receivedBytes: 250_000,
        state: DownloadState.InProgress,
        totalBytes: 1_000_000,
        window: undefined,
      },
    ],
  },
});

export const DownloadsScene = () => (
  <DomicileProvider domicile={DESKTOP.domicile}>
    <Bar>
      <Downloads />
    </Bar>
  </DomicileProvider>
);
