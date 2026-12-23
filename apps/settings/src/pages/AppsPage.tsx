import type { OptionsPageProps } from "../config-editor";
import { Page } from "../Page";
import { AppLimitsGroup } from "./AppLimitsGroup";
import { FileSearchGroup } from "./FileSearchGroup";
import { StartupGroup } from "./StartupGroup";

/** What opens at startup, what the launcher finds, and what apps may do. */
export const AppsPage = ({ editor, shellOptions, title }: OptionsPageProps) => (
  <Page readOnly={editor.readOnly} title={title}>
    <StartupGroup editor={editor} />
    <FileSearchGroup editor={editor} />
    <AppLimitsGroup editor={editor} />
    {shellOptions}
  </Page>
);
