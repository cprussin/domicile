import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { useEffect, useState } from "react";

import { css } from "../../styled-system/css";
import { flex } from "../../styled-system/patterns";
import type { Report } from "../config-editor";
import type { MadeDesktop, SettingsHost } from "../host";
import { SettingRow } from "../SettingRow";
import type { Trying } from "../useShellTrial";

type Props = {
  host: SettingsHost;
  report: Report;
  trying: Trying;
};

/** The desktops the assistant made for the user. Nothing before the first. */
export const MadeDesktops = ({ host, report, trying }: Props) => {
  const [desktops, setDesktops] = useState<MadeDesktop[]>([]);
  useEffect(() => {
    host
      .madeDesktops()
      .then(setDesktops, report("Couldn't list the desktops you made"));
  }, [host, report]);
  return (
    desktops.length > 0 && (
      <RowGroup title="Desktops you made">
        {desktops.map((desktop) => (
          <Made
            desktop={desktop}
            host={host}
            key={desktop.name}
            report={report}
            trying={trying}
          />
        ))}
      </RowGroup>
    )
  );
};

type MadeProps = Props & { desktop: MadeDesktop };

const Made = ({
  desktop: { name, picture },
  host,
  report,
  trying: { busy, tryMade },
}: MadeProps) => (
  <div className={rowStyles}>
    <span aria-hidden="true" className={frameStyles}>
      {picture !== undefined && (
        <img alt="" className={pictureStyles} src={picture} />
      )}
    </span>
    <div className={settingStyles}>
      <SettingRow divided={false} title={asTitle(name)}>
        <Button
          onClick={() => {
            host.openMadeDesktop(name).catch(report("Couldn't open its files"));
          }}
          size="sm"
          variant="ghost"
        >
          Show files
        </Button>
        <Button
          disabled={busy !== undefined}
          loading={typeof busy === "object" && busy.made === name}
          onClick={() => {
            tryMade(name);
          }}
          size="sm"
          variant="outline"
        >
          Try it
        </Button>
      </SettingRow>
    </div>
  </div>
);

/** `name` as a person reads it: `rainy-library` is Rainy library. */
const asTitle = (name: string): string => {
  const words = name.replaceAll("-", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

const rowStyles = flex({
  "&:first-child": { borderBlockStart: "none", paddingBlockStart: 0 },
  "&:last-child": { paddingBlockEnd: 0 },
  align: "center",
  borderBlockStart: "1px solid {colors.divider}",
  gap: 4,
  paddingBlock: 3,
});

const settingStyles = css({ flex: 1, minInlineSize: 0 });

const frameStyles = css({
  aspectRatio: "16 / 10",
  backgroundColor: "fillSubtle",
  border: "1px solid {colors.divider}",
  borderRadius: "md",
  flex: "none",
  inlineSize: 28,
  overflow: "hidden",
});

const pictureStyles = css({
  blockSize: "100%",
  display: "block",
  inlineSize: "100%",
  objectFit: "cover",
});
