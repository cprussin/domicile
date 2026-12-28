import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Drilldown } from "@domicile-desktop/sdk-component-library/Drilldown";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { ShellPermissionRow } from "@domicile-desktop/sdk-component-library/ShellPermissionRow";
import { shellPermissionName } from "@domicile-desktop/sdk-component-library/shell-permission-words";
import type { ReactNode } from "react";
import { useState } from "react";

import { css } from "../../styled-system/css";
import { stack } from "../../styled-system/patterns";
import type { Report } from "../config-editor";
import { desktopTitle } from "../desktop-title";
import type { KnownShell, SettingsHost, ShellPermissionChange } from "../host";
import { Notice } from "../Notice";
import { Page } from "../Page";
import { SettingRow } from "../SettingRow";
import { useShells } from "../useShells";

type Props = {
  title: string;
  /** Goes back to the page that opened this one. */
  onBack: () => void;
  host: SettingsHost;
  report: Report;
};

/**
 * What the shell running now may do, and each other shell the user agreed to
 * run, opening onto the same switches.
 */
export const ShellPermissionsPage = ({
  host,
  onBack,
  report,
  title,
}: Props) => {
  const { failure, set, shells } = useShells(host, report);
  const [open, setOpen] = useState<string | undefined>(undefined);
  const running = shells?.filter((shell) => shell.running) ?? [];
  const others = shells?.filter((shell) => !shell.running) ?? [];
  const shown = others.find(({ spec }) => spec === open);
  return (
    <Page onBack={onBack} title={title}>
      {failure !== undefined && (
        <Notice tone="danger">
          Couldn't read what shells can do:{" "}
          {failure instanceof Error ? failure.message : String(failure)}
        </Notice>
      )}
      <Drilldown
        detail={
          shown === undefined
            ? undefined
            : {
                content: <Switches onSet={set} shell={shown} />,
                title: nameOf(shown),
              }
        }
        onBack={() => {
          setOpen(undefined);
        }}
      >
        <div className={groupsStyles}>
          {running.map((shell) => (
            <Switches
              end={<span className={nowStyles}>Your desktop now</span>}
              key={shell.spec}
              onSet={set}
              shell={shell}
              title={nameOf(shell)}
            />
          ))}
          {others.length > 0 && (
            <RowGroup title="Other shells you've used">
              {others.map((shell) => (
                <SettingRow
                  hint={hintOf(shell)}
                  key={shell.spec}
                  title={nameOf(shell)}
                >
                  {(shell.permissions.length > 0 ||
                    foldersOf(shell).length > 0) && (
                    <Button
                      label={`Show ${nameOf(shell)}`}
                      onClick={() => {
                        setOpen(shell.spec);
                      }}
                      size="sm"
                      variant="outline"
                    >
                      Show
                    </Button>
                  )}
                </SettingRow>
              ))}
            </RowGroup>
          )}
        </div>
      </Drilldown>
    </Page>
  );
};

type SwitchesProps = {
  end?: ReactNode;
  onSet: (change: ShellPermissionChange) => void;
  shell: KnownShell;
  title?: string;
};

/**
 * A switch for each permission `shell` is asked about, or why there are none,
 * and the folders the user picked for it.
 */
const Switches = ({ end, onSet, shell, title }: SwitchesProps) => {
  const { permissions, running, spec } = shell;
  const folders = foldersOf(shell);
  return permissions.length === 0 && folders.length === 0 ? (
    <RowGroup end={end} title={title}>
      <p className={unaskedStyles}>{summaryOf(shell)}</p>
    </RowGroup>
  ) : (
    <RowGroup
      end={end}
      note={
        running
          ? `Turning one off works right away. ${nameOf(shell)} keeps running.`
          : undefined
      }
      title={title}
    >
      <div className={switchesStyles}>
        {permissions.map(({ allowed, permission, site }) => (
          <ShellPermissionRow
            checked={allowed}
            key={shellPermissionName({ permission, site })}
            onCheckedChange={(next) => {
              onSet({
                allowed: next,
                kind: "switch",
                permission,
                shell: spec,
                site,
              });
            }}
            permission={permission}
            site={site}
          />
        ))}
      </div>
      {folders.map((folder) => (
        <SettingRow
          hint={folder}
          key={folder}
          title={`See the folder “${lastPart(folder)}”`}
        >
          <Button
            label={`Take back ${folder}`}
            onClick={() => {
              onSet({ folder, kind: "take_folder", shell: spec });
            }}
            size="sm"
            variant="outline"
          >
            Take back
          </Button>
        </SettingRow>
      ))}
    </RowGroup>
  );
};

/** The folders the user picked for `shell`, which it can read. */
const foldersOf = ({ folders }: KnownShell): readonly string[] => folders ?? [];

const lastPart = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

/** What `shell` calls itself, or where it came from if that isn't known. */
const nameOf = ({ name, spec }: KnownShell): string =>
  name ?? (isFolder(spec) ? desktopTitle(lastPart(spec)) : spec);

/** Whether `spec` is a folder of the user's, as a desktop they made is. */
const isFolder = (spec: string): boolean => spec.startsWith("/");

/** `summaryOf`, and the folder that `nameOf` shortened. */
const hintOf = (shell: KnownShell): string =>
  isFolder(shell.spec)
    ? `${summaryOf(shell)} · ${shell.spec}`
    : summaryOf(shell);

/** How much of what it asked for `shell` may do. */
const summaryOf = (shell: KnownShell): string => {
  const { bundled, permissions, spec } = shell;
  const folders = foldersOf(shell).length;
  if (bundled) {
    return spec.startsWith("@domicile-desktop/")
      ? "Comes with Domicile, so it doesn't ask."
      : "It's your own, so it doesn't ask.";
  } else if (permissions.length === 0 && folders > 0) {
    return folders === 1
      ? "Sees 1 folder you picked"
      : `Sees ${folders.toString()} folders you picked`;
  } else if (permissions.length === 0) {
    return "Hasn't asked for anything.";
  } else {
    const allowed = permissions.filter((each) => each.allowed).length;
    return `Allowed ${allowed} of ${permissions.length}`;
  }
};

const groupsStyles = stack({ gap: 7 });

// The rows space themselves too.
const switchesStyles = css({
  "&:last-child": { marginBlockEnd: -2 },
  marginBlockStart: -2,
});

const nowStyles = css({ color: "muted", fontSize: "sm" });

const unaskedStyles = css({ color: "muted", fontSize: "sm", margin: 0 });
