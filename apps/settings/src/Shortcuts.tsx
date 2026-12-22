import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Kbd } from "@domicile-desktop/sdk-component-library/Kbd";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { KeyboardIcon } from "@phosphor-icons/react/dist/ssr/Keyboard";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { useId, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { DeskKey, Holder } from "./desk-keys";
import { HolderKind, matching, USUAL_MODE } from "./desk-keys";
import type { Extensions } from "./extensions";
import { useFound } from "./found-setting";
import type { SettingsHost } from "./host";
import { Notice } from "./Notice";
import { SettingRow } from "./SettingRow";
import { useDeskKeys } from "./useDeskKeys";

type Props = {
  extensions: Extensions;
  host: SettingsHost;
  /** Opens the Extensions page, which changes extensions' keys. */
  onChangeExtensions: () => void;
};

/**
 * Every key and gesture on the desk by who holds it, each with what it does
 * and what else has the same keys, found by words or keys.
 */
export const Shortcuts = ({ extensions, host, onChangeExtensions }: Props) => {
  const { failure, keys } = useDeskKeys(extensions, host);
  const titleId = useId();
  const [search, setSearch] = useState("");
  const [onlyClashes, setOnlyClashes] = useState(false);
  const clashing = keys?.filter(({ clashes }) => clashes.length > 0) ?? [];
  // The button that turns it off goes with the last clash.
  const narrowed = onlyClashes && clashing.length > 0;
  const shown =
    keys === undefined
      ? undefined
      : matching(narrowed ? clashing : keys, search);
  return (
    <section aria-labelledby={titleId} className={shortcutsStyles}>
      <h2 className={titleStyles} id={titleId} {...useFound("Shortcuts")}>
        Shortcuts
      </h2>
      {failure !== undefined && (
        <Notice tone="danger">
          Couldn't list the shortcuts:{" "}
          {failure instanceof Error ? failure.message : String(failure)}
        </Notice>
      )}
      {shown !== undefined && (
        <>
          <Input
            aria-label="Search shortcuts"
            onChange={(event) => {
              setSearch(event.target.value);
            }}
            placeholder="Search by what it does, or by keys such as Meta+Shift"
            prefixIcon={<MagnifyingGlassIcon />}
            type="search"
            value={search}
          />
          {clashing.length > 0 && (
            <Notice>
              <span className={clashStyles}>
                <span>
                  {clashing.length === 1
                    ? "1 shortcut's keys are also used by something else."
                    : `${String(clashing.length)} shortcuts share their keys with something else.`}
                </span>
                <Button
                  onClick={() => {
                    setOnlyClashes(!narrowed);
                  }}
                  size="sm"
                  variant="outline"
                >
                  {narrowed ? "Show all" : "Show them"}
                </Button>
              </span>
            </Notice>
          )}
          {shown.length === 0 ? (
            <RowGroup>
              <EmptyState
                {...(search.trim() === ""
                  ? {
                      hint: "The desktop, extensions and apps list theirs here.",
                      icon: KeyboardIcon,
                      title: "No shortcuts",
                    }
                  : {
                      hint: "Try another word, or keys such as Meta+H.",
                      icon: MagnifyingGlassIcon,
                      title: "No shortcut matches",
                    })}
              />
            </RowGroup>
          ) : (
            [...Map.groupBy(shown, ({ holder }) => sectionOf(holder))].map(
              ([section, held]) => (
                <RowGroup key={section} title={section}>
                  {held.map((key) => (
                    <SettingRow
                      hint={<Hint deskKey={key} />}
                      key={`${key.chord.spelled} ${key.title} ${key.detail ?? ""}`}
                      title={key.title}
                    >
                      <Kbd>{key.chord.shown}</Kbd>
                    </SettingRow>
                  ))}
                </RowGroup>
              ),
            )
          )}
          {keys?.some(({ holder }) => holder.kind === HolderKind.Extension) ===
            true && (
            <div>
              <Button onClick={onChangeExtensions} size="sm" variant="outline">
                Change extensions' shortcuts
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
};

/** The card a holder's keys are in. */
const sectionOf = (holder: Holder): string => {
  switch (holder.kind) {
    case HolderKind.Shell:
      return holder.mode === USUAL_MODE
        ? "Desktop"
        : `${holder.mode.charAt(0).toUpperCase()}${holder.mode.slice(1)} mode`;
    case HolderKind.Extension:
    case HolderKind.App:
      return holder.name;
  }
};

/** The command under a key's title, and a line for each clash. */
const Hint = ({ deskKey: { clashes, detail } }: { deskKey: DeskKey }) => (
  <>
    {detail}
    {clashes.map((clash) => (
      <span className={warningStyles} key={clash}>
        <WarningIcon size={14} weight="fill" />
        {clash}
      </span>
    ))}
  </>
);

const shortcutsStyles = flex({
  direction: "column",
  gap: 5,
  marginBlockStart: 4,
});

const titleStyles = css({
  "&[data-found]": {
    animation: "flash {durations.crossfade} {easings.out}",
    borderRadius: "md",
  },
  color: "foreground",
  fontSize: "lg",
  fontWeight: "semibold",
  letterSpacing: "tight",
  margin: 0,
});

const clashStyles = flex({
  alignItems: "center",
  gap: 3,
  justify: "space-between",
  wrap: "wrap",
});

const warningStyles = css({
  "& svg": { color: "warning", flexShrink: 0 },
  alignItems: "center",
  color: "foreground",
  display: "flex",
  gap: 1.5,
});
