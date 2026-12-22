import type { Dispatch, SetStateAction } from "react";

import type { Drafts } from "../CodeEditor";
import type { Report } from "../config-editor";
import type { SettingsFiles, SettingsHost, Target } from "../host";
import { Page } from "../Page";
import { CodeGroup } from "./CodeGroup";
import { LogsGroup } from "./LogsGroup";

type Props = {
  title: string;
  /** The config and the shell, or `undefined` while they load. */
  files: SettingsFiles | undefined;
  host: SettingsHost;
  onWrite: (file: Target, text: string) => Promise<void>;
  report: Report;
  /** The unsaved edits, held above the pages so leaving this one keeps them. */
  drafts: Drafts;
  onDrafts: Dispatch<SetStateAction<Drafts>>;
};

/** Logs for a bug report, and the config and the shell as code. */
export const AdvancedPage = ({
  drafts,
  files,
  host,
  onDrafts,
  onWrite,
  report,
  title,
}: Props) => (
  <Page title={title}>
    <LogsGroup host={host} report={report} />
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
