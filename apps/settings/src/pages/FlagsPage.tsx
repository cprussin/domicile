import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { Select } from "@domicile-desktop/sdk-component-library/Select";
import { ToggleGroup } from "@domicile-desktop/sdk-component-library/ToggleGroup";
import { FlagIcon } from "@phosphor-icons/react/dist/ssr/Flag";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { useState } from "react";

import { css } from "../../styled-system/css";
import { flex } from "../../styled-system/patterns";
import type { Report } from "../config-editor";
import {
  FlagList,
  isFound,
  isListed,
  needsRestart,
  optionNames,
  whyUnavailable,
} from "../flags";
import type {
  EngineFlag,
  EngineFlagChoice,
  EngineFlags,
  SettingsHost,
} from "../host";
import { Notice } from "../Notice";
import { Page } from "../Page";
import { SettingRow } from "../SettingRow";
import { TextSetting } from "../TextSetting";
import { useEngineFlags } from "../useEngineFlags";

/** How many flags to draw at a time: the engine has over 800. */
const PAGE_LENGTH = 50;

type Props = {
  title: string;
  /** Goes back to the page that opened this one. */
  onBack: () => void;
  host: SettingsHost;
  /** The id of the flag to open on, if any. Key the page by it. */
  linked?: string | undefined;
  report: Report;
};

/**
 * Chromium's flags: found by name, description or id, changed from the
 * engine's next start, and each that can't be changed with why.
 */
export const FlagsPage = ({ host, linked, onBack, report, title }: Props) => {
  const { choose, failure, listed, resetAll, restart } = useEngineFlags(
    host,
    report,
  );
  return (
    <Page onBack={onBack} title={title}>
      <p className={introStyles}>
        Unfinished features of the browser. They can break sites or the browser
        itself, and any of them can go away.
      </p>
      {failure !== undefined && (
        <Notice tone="danger">
          Couldn't list the flags:{" "}
          {failure instanceof Error ? failure.message : String(failure)}
        </Notice>
      )}
      {listed !== undefined && (
        <>
          <RestartNotice
            listed={listed}
            onResetAll={resetAll}
            onRestart={restart}
          />
          <Flags flags={listed.flags} linked={linked} onChoose={choose} />
        </>
      )}
    </Page>
  );
};

type RestartNoticeProps = {
  listed: EngineFlags;
  onResetAll: () => void;
  onRestart: () => void;
};

/**
 * That flags wait for a restart, or that the browser started without them,
 * with buttons to restart it and to reset every flag.
 */
const RestartNotice = ({
  listed: { flags, left_out },
  onResetAll,
  onRestart,
}: RestartNoticeProps) => {
  const [confirming, setConfirming] = useState(false);
  const waiting = flags.filter(needsRestart).length;
  const changed = flags.some((flag) => isListed(flag, FlagList.Changed));
  return waiting === 0 && !changed ? undefined : (
    <Notice tone={left_out && changed ? "danger" : "info"}>
      <span className={noticeStyles}>
        <span>{noticeText({ changed, leftOut: left_out, waiting })}</span>
        <span className={buttonsStyles}>
          {changed && (
            <Button onClick={onResetAll} size="sm" variant="outline">
              Reset all
            </Button>
          )}
          {waiting > 0 && (
            <Button
              onClick={() => {
                setConfirming(true);
              }}
              size="sm"
            >
              Restart browser
            </Button>
          )}
        </span>
      </span>
      <ModalDialog
        footer={
          <>
            <ModalDialog.CloseButton variant="ghost">
              Not now
            </ModalDialog.CloseButton>
            <Button
              onClick={() => {
                setConfirming(false);
                onRestart();
              }}
            >
              Restart
            </Button>
          </>
        }
        onOpenChange={setConfirming}
        open={confirming}
        title="Restart the browser?"
      >
        <p className={dialogTextStyles}>
          Every browser window closes, and so does Settings. Your other apps
          stay open.
        </p>
      </ModalDialog>
    </Notice>
  );
};

const noticeText = ({
  changed,
  leftOut,
  waiting,
}: {
  changed: boolean;
  leftOut: boolean;
  waiting: number;
}): string => {
  if (leftOut && changed) {
    return "The browser started without your flags, because it kept failing with them. Reset the one that causes it, then restart.";
  } else if (waiting > 0) {
    return waiting === 1
      ? "1 change waits for the browser to restart."
      : `${String(waiting)} changes wait for the browser to restart.`;
  } else {
    return "Your changed flags are in use.";
  }
};

type FlagsProps = {
  flags: EngineFlag[];
  linked: string | undefined;
  onChoose: (choice: EngineFlagChoice) => void;
};

/** The flags a search and a list pick, a page of them at a time. */
const Flags = ({ flags, linked, onChoose }: FlagsProps) => {
  const [search, setSearch] = useState(
    linked === undefined ? "" : `#${linked}`,
  );
  const [list, setList] = useState(() =>
    flags.some(({ id, unavailable }) => id === linked && unavailable)
      ? FlagList.Unavailable
      : FlagList.Available,
  );
  const [length, setLength] = useState(PAGE_LENGTH);
  const found = flags.filter((flag) => isFound(flag, search));
  const inList = (each: FlagList) =>
    found.filter((flag) => isListed(flag, each));
  const shown = inList(list);
  return (
    <RowGroup>
      <Input
        aria-label="Search flags"
        onChange={(event) => {
          setSearch(event.target.value);
          setLength(PAGE_LENGTH);
        }}
        placeholder="Search flags"
        size="sm"
        type="search"
        value={search}
      />
      <ToggleGroup
        label="Show"
        onValueChange={(picked) => {
          // Pressing the picked list again keeps it.
          if (picked !== undefined) {
            setList(picked);
            setLength(PAGE_LENGTH);
          }
        }}
        options={LISTS.map(({ label, value }) => ({
          label: `${label} (${String(inList(value).length)})`,
          value,
        }))}
        value={list}
      />
      {shown.length === 0 ? (
        <NoFlags list={list} searched={search.trim() !== ""} />
      ) : (
        <div>
          {shown.slice(0, length).map((flag) => (
            <FlagRow flag={flag} key={flag.id} onChoose={onChoose} />
          ))}
        </div>
      )}
      {shown.length > length && (
        <Button
          onClick={() => {
            setLength(length + PAGE_LENGTH);
          }}
          size="sm"
          variant="outline"
        >
          Show more
        </Button>
      )}
    </RowGroup>
  );
};

const LISTS = [
  { label: "Available", value: FlagList.Available },
  { label: "Unavailable", value: FlagList.Unavailable },
  { label: "Changed", value: FlagList.Changed },
] as const;

/** In place of an empty list. */
const NoFlags = ({ list, searched }: { list: FlagList; searched: boolean }) =>
  !searched && list === FlagList.Changed ? (
    <EmptyState
      hint="Flags you change show up here."
      icon={FlagIcon}
      title="Every flag is at its default"
    />
  ) : (
    <EmptyState
      hint="Try another name, or another list above."
      icon={MagnifyingGlassIcon}
      title="No flag matches"
    />
  );

type FlagRowProps = {
  flag: EngineFlag;
  onChoose: (choice: EngineFlagChoice) => void;
};

/** One flag: what it does, its id, and its options or why it has none. */
const FlagRow = ({ flag, onChoose }: FlagRowProps) => (
  <SettingRow
    hint={
      <span className={hintStyles}>
        <span>{flag.description}</span>
        <span className={idStyles}>#{flag.id}</span>
        {flag.unavailable !== undefined && (
          <span className={noteStyles}>{whyUnavailable(flag.unavailable)}</span>
        )}
        {needsRestart(flag) && (
          <span className={noteStyles}>Changes when the browser restarts</span>
        )}
      </span>
    }
    title={flag.name}
  >
    {flag.unavailable === undefined ? (
      <FlagOptions flag={flag} onChoose={onChoose} />
    ) : (
      flag.chosen !== 0 && (
        <Button
          label={`Reset ${flag.name}`}
          onClick={() => {
            onChoose({ flag: flag.id, option: 0 });
          }}
          size="sm"
          variant="outline"
        >
          Reset
        </Button>
      )
    )}
  </SettingRow>
);

/** A flag's options, and its text if it takes some and is on. */
const FlagOptions = ({ flag, onChoose }: FlagRowProps) => (
  <span className={optionsStyles}>
    <Select
      aria-label={flag.name}
      onValueChange={(option) => {
        if (option !== null) {
          onChoose({ flag: flag.id, option });
        }
      }}
      options={optionNames(flag).map((label, value) => ({ label, value }))}
      size="sm"
      value={flag.chosen}
    />
    {flag.text !== undefined && flag.chosen !== 0 && (
      <TextSetting
        disabled={false}
        label={`Text for ${flag.name}`}
        onCommit={(text) => {
          onChoose({ flag: flag.id, option: flag.chosen, text });
          return true;
        }}
        value={flag.text}
      />
    )}
  </span>
);

const introStyles = css({ color: "muted", fontSize: "sm", margin: 0 });

const noticeStyles = flex({
  alignItems: "center",
  gap: 3,
  justify: "space-between",
  wrap: "wrap",
});

const buttonsStyles = flex({ gap: 2 });

const dialogTextStyles = css({ color: "muted", fontSize: "xs", margin: 0 });

const hintStyles = flex({ direction: "column", gap: 1 });

const idStyles = css({ fontFamily: "mono", overflowWrap: "anywhere" });

const noteStyles = css({ color: "foreground" });

const optionsStyles = flex({
  alignItems: "flex-end",
  direction: "column",
  gap: 2,
});
