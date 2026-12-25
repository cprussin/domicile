import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { useState } from "react";

import { css } from "../../styled-system/css";
import type { Report } from "../config-editor";
import type { HistorySource, SettingsHost } from "../host";
import { SettingRow } from "../SettingRow";

type Props = {
  host: Pick<SettingsHost, "importHistory">;
  /** An import started, resolving with how many visits it added. */
  onImport: (importing: Promise<number>) => void;
  report: Report;
  /** The other browsers' profiles, at least one. */
  sources: readonly HistorySource[];
};

/** Copies history from each browser this computer has. */
export const HistoryStep = ({ host, onImport, report, sources }: Props) => (
  <>
    <RowGroup>
      {[...Map.groupBy(sources, ({ from }) => from)].map(
        ([browser, profiles]) => (
          <BrowserRow
            host={host}
            key={browser}
            name={browser}
            onImport={onImport}
            profiles={profiles}
            report={report}
          />
        ),
      )}
    </RowGroup>
    <p className={noteStyles}>
      Your other browser keeps its own copy. Sign-ins stay there, so you'll sign
      in to sites again. Extensions from the Chrome Web Store work here.
    </p>
  </>
);

type RowProps = Omit<Props, "sources"> & {
  name: string;
  profiles: readonly HistorySource[];
};

/** One browser, and how bringing its history over is going. */
const BrowserRow = ({ host, name, onImport, profiles, report }: RowProps) => {
  const [stage, setStage] = useState<Stage>(Stage.Waiting());
  const bring = async () => {
    setStage(Stage.Bringing());
    const importing = importAll(host, profiles);
    onImport(importing);
    try {
      setStage(Stage.Brought(await importing));
    } catch (error) {
      setStage(Stage.Waiting());
      report(`Couldn't bring over ${name}'s history`)(error);
    }
  };
  return (
    <SettingRow
      hint={
        profiles.length === 1
          ? "The last 90 days."
          : `The last 90 days, from ${profiles.length} profiles.`
      }
      title={name}
    >
      {stage.kind === StageKind.Brought ? (
        <span role="status">{broughtOver(stage.added)}</span>
      ) : (
        <Button
          label={`Bring over ${name}'s history`}
          loading={stage.kind === StageKind.Bringing}
          onClick={() => {
            void bring();
          }}
          variant="accent"
        >
          Bring it over
        </Button>
      )}
    </SettingRow>
  );
};

const importAll = async (
  host: Props["host"],
  profiles: readonly HistorySource[],
): Promise<number> => {
  let added = 0;
  // One at a time: the desktop runs one import at once.
  for (const { id } of profiles) {
    added += await host.importHistory(id);
  }
  return added;
};

const broughtOver = (added: number): string =>
  added === 1
    ? "1 visit brought over"
    : `${added.toLocaleString()} visits brought over`;

enum StageKind {
  Bringing,
  Brought,
  Waiting,
}

const Stage = {
  Bringing: () => ({ kind: StageKind.Bringing as const }),
  Brought: (added: number) => ({ added, kind: StageKind.Brought as const }),
  Waiting: () => ({ kind: StageKind.Waiting as const }),
};

type Stage = ReturnType<(typeof Stage)[keyof typeof Stage]>;

const noteStyles = css({ color: "muted", marginBlockStart: 4 });
