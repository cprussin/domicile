import { Tabs } from "@domicile-desktop/sdk-component-library/Tabs";
import type { Dispatch, SetStateAction } from "react";
import { useId } from "react";

import { css } from "../../styled-system/css";
import { stack } from "../../styled-system/patterns";
import type { Draft, Drafts } from "../CodeEditor";
import { CodeEditor } from "../CodeEditor";
import type { Report } from "../config-editor";
import type { HostFile, SettingsFiles, Target } from "../host";

type Props = {
  files: SettingsFiles;
  onWrite: (file: Target, text: string) => Promise<void>;
  report: Report;
  /** The unsaved edits, held above the pages so leaving this one keeps them. */
  drafts: Drafts;
  onDrafts: Dispatch<SetStateAction<Drafts>>;
};

/** The config and the shell as code, each in an editor. */
export const CodeGroup = ({
  drafts,
  files,
  onDrafts,
  onWrite,
  report,
}: Props) => {
  const headingId = useId();
  const editor = (target: Target, file: HostFile | undefined, none: string) =>
    file === undefined ? (
      <p className={noneStyles}>{none}</p>
    ) : (
      <CodeEditor
        draft={drafts[target]}
        file={file}
        onDraft={(draft) => {
          onDrafts((current) => ({ ...current, [target]: draft }));
        }}
        onSave={(text) => {
          onWrite(target, text).then(() => {
            onDrafts((current) => ({
              ...current,
              [target]: unsaved(current[target], text),
            }));
          }, report("Couldn't save"));
        }}
      />
    );
  return (
    <section aria-labelledby={headingId} className={groupStyles}>
      <h2 className={headingStyles} id={headingId}>
        Edit as code
      </h2>
      <Tabs
        defaultValue="config"
        label="File"
        tabs={[
          {
            content: editor(
              "config",
              files.config,
              "This desktop has no config file, so it runs the defaults.",
            ),
            label: "Config",
            value: "config",
          },
          {
            content: editor(
              "shell",
              files.shell,
              "This desktop's shell comes already built, with no file to edit here.",
            ),
            label: "Shell",
            value: "shell",
          },
        ]}
      />
    </section>
  );
};

/** What `draft` holds beyond `saved`, typed while it was being saved. */
const unsaved = (draft: Draft | undefined, saved: string): Draft | undefined =>
  draft === undefined || draft.text === saved
    ? undefined
    : { base: saved, text: draft.text };

const groupStyles = stack({ gap: 2.5 });

const headingStyles = css({
  fontSize: "md",
  fontWeight: "semibold",
  letterSpacing: "tight",
  margin: 0,
});

const noneStyles = css({ color: "muted", fontSize: "sm", paddingBlock: 4 });
