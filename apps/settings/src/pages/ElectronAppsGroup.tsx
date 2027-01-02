import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";

import type { ConfigEditor } from "../config-editor";
import { isSharing, withSharing } from "../electron-apps";
import { useFound } from "../found-setting";
import type { SettingsHost } from "../host";
import { SwitchRow } from "../SwitchRow";
import { useElectronApps } from "../useElectronApps";

const TITLE = "Share the desktop's browser";

type Props = { editor: ConfigEditor; host: SettingsHost };

/**
 * `electron`: which of the installed Electron apps run on the desktop's
 * browser. Absent on a computer with none.
 */
export const ElectronAppsGroup = ({ editor, host }: Props) => {
  const apps = useElectronApps(host, editor.report);
  const found = useFound(TITLE);
  const { electron } = editor.settings;
  return (
    apps.length > 0 && (
      <RowGroup
        note="These apps come with a browser of their own. Sharing the desktop's uses less memory. A change takes effect the next time the app opens, and you may need to sign in to it again."
        title={TITLE}
        {...found}
      >
        {apps.map((app) => (
          <SwitchRow
            checked={isSharing(app, electron)}
            disabled={editor.readOnly !== undefined}
            hint={app.can_run ? undefined : "Doesn't work with it yet."}
            key={app.ids[0]}
            label={app.name}
            onChange={(share) => {
              editor.set(["electron"], withSharing(app, electron, share));
            }}
          />
        ))}
      </RowGroup>
    )
  );
};
