import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";

import type { Report } from "../config-editor";
import type { SettingsFiles, SettingsHost, Target } from "../host";
import { OpenRow } from "../OpenRow";
import { Page } from "../Page";
import { PAGES, PageId } from "../pages";
import { CodeGroup } from "./CodeGroup";
import { LogsGroup } from "./LogsGroup";

type Props = {
  title: string;
  /** The config and the shell, or `undefined` while they load. */
  files: SettingsFiles | undefined;
  host: SettingsHost;
  /** Opens another page. */
  onPage: (page: PageId) => void;
  onWrite: (file: Target, text: string) => Promise<void>;
  report: Report;
};

/** Logs for a bug report, Chromium's flags, and the config and the shell as code. */
export const AdvancedPage = ({
  files,
  host,
  onPage,
  onWrite,
  report,
  title,
}: Props) => (
  <Page title={title}>
    <LogsGroup host={host} report={report} />
    <RowGroup title="Browser experiments">
      <OpenRow
        hint="Unfinished features of the browser, which can break sites or the browser itself."
        onOpen={() => {
          onPage(PageId.Flags);
        }}
        title={PAGES[PageId.Flags].title}
      />
    </RowGroup>
    {files !== undefined && (
      <CodeGroup files={files} onWrite={onWrite} report={report} />
    )}
  </Page>
);
