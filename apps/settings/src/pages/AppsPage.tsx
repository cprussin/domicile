import type { OptionsPageProps } from "../config-editor";
import type { SettingsHost } from "../host";
import { Page } from "../Page";
import { AppLimitsGroup } from "./AppLimitsGroup";
import { ElectronAppsGroup } from "./ElectronAppsGroup";
import { FileSearchGroup } from "./FileSearchGroup";
import { StartupGroup } from "./StartupGroup";

type Props = OptionsPageProps & { host: SettingsHost };

/** What opens at startup, what the launcher finds, and what Electron apps run on, and what apps may do. */
export const AppsPage = ({ editor, host, shellOptions, title }: Props) => (
  <Page readOnly={editor.readOnly} title={title}>
    <StartupGroup editor={editor} />
    <FileSearchGroup editor={editor} />
    <ElectronAppsGroup editor={editor} host={host} />
    <AppLimitsGroup editor={editor} />
    {shellOptions}
  </Page>
);
