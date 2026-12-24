import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import type { Dispatch, SetStateAction } from "react";

import type { Drafts } from "../CodeEditor";
import type { Report } from "../config-editor";
import type { SettingsFiles, SettingsHost, Target } from "../host";
import { OpenRow } from "../OpenRow";
import { Page } from "../Page";
import { PAGES, PageId } from "../pages";
import { CodeGroup } from "./CodeGroup";
import { LogsGroup } from "./LogsGroup";
import { SetupGroup } from "./SetupGroup";

type Props = {
  title: string;
  /** The config and the shell, or `undefined` while they load. */
  files: SettingsFiles | undefined;
  host: SettingsHost;
  /** Opens another page. */
  onPage: (page: PageId) => void;
  /** Runs setup again. */
  onSetup: () => void;
  onWrite: (file: Target, text: string) => Promise<void>;
  report: Report;
  /** The unsaved edits, held above the pages so leaving this one keeps them. */
  drafts: Drafts;
  onDrafts: Dispatch<SetStateAction<Drafts>>;
};

/** Logs for a bug report, Chromium's flags, and the config and the shell as code. */
export const AdvancedPage = ({
  drafts,
  files,
  host,
  onDrafts,
  onPage,
  onSetup,
  onWrite,
  report,
  title,
}: Props) => (
  <Page title={title}>
    <SetupGroup host={host} onSetup={onSetup} report={report} />
    <LogsGroup host={host} report={report} />
    <RowGroup title="Browser experiments">
      <OpenRow
        hint="Unfinished features of the browser, which can break sites or the browser itself."
        onOpen={onPage}
        page={PageId.Flags}
        title={PAGES[PageId.Flags].title}
      />
    </RowGroup>
    {files !== undefined && (
      <CodeGroup
        drafts={drafts}
        files={files}
        onDrafts={onDrafts}
        onWrite={onWrite}
        report={report}
      />
    )}
  </Page>
);
