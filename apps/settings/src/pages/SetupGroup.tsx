import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { useEffect, useState } from "react";

import type { Report } from "../config-editor";
import type { SettingsHost } from "../host";
import { SettingRow } from "../SettingRow";

type Props = {
  host: Pick<SettingsHost, "startTour" | "tourOffered">;
  onSetup: () => void;
  report: Report;
};

/** Setup again, and the tour on a shell that has one. */
export const SetupGroup = ({ host, onSetup, report }: Props) => {
  const [tour, setTour] = useState(false);
  useEffect(() => {
    let current = true;
    host.tourOffered().then((offered) => {
      if (current) {
        setTour(offered);
      }
    }, report("Couldn't ask the desktop for its tour"));
    return () => {
      current = false;
    };
  }, [host, report]);
  return (
    <RowGroup title="Getting started">
      <SettingRow
        hint="The first questions again, with your answers filled in."
        title="Setup"
      >
        <Button onClick={onSetup} size="sm" variant="outline">
          Run setup again
        </Button>
      </SettingRow>
      {tour && (
        <SettingRow
          hint="Windows, workspaces and the launcher, in about a minute."
          title="Tour"
        >
          <Button
            onClick={() => {
              host.startTour().catch(report("Couldn't start the tour"));
            }}
            size="sm"
            variant="outline"
          >
            Take the tour
          </Button>
        </SettingRow>
      )}
    </RowGroup>
  );
};
