import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Drilldown } from "@domicile-desktop/sdk-component-library/Drilldown";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";
import { ShellPermissionRow } from "@domicile-desktop/sdk-component-library/ShellPermissionRow";
import type { ReactNode } from "react";
import { useState } from "react";

import { css } from "../../styled-system/css";
import { stack } from "../../styled-system/patterns";
import type { Report } from "../config-editor";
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
                  hint={summaryOf(shell)}
                  key={shell.spec}
                  title={nameOf(shell)}
                >
                  {shell.permissions.length > 0 && (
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

/** A switch for each permission `shell` is asked about, or why there are none. */
const Switches = ({ end, onSet, shell, title }: SwitchesProps) => {
  const { permissions, running, spec } = shell;
  return permissions.length === 0 ? (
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
        {permissions.map(({ allowed, permission }) => (
          <ShellPermissionRow
            checked={allowed}
            key={permission}
            onCheckedChange={(next) => {
              onSet({ allowed: next, permission, shell: spec });
            }}
            permission={permission}
          />
        ))}
      </div>
    </RowGroup>
  );
};

/** What `shell` calls itself, or where it came from if that isn't known. */
const nameOf = ({ name, spec }: KnownShell): string => name ?? spec;

/** How much of what it asked for `shell` may do. */
const summaryOf = ({ bundled, permissions, spec }: KnownShell): string => {
  if (bundled) {
    return spec.startsWith("@domicile-desktop/")
      ? "Comes with Domicile, so it doesn't ask."
      : "It's your own, so it doesn't ask.";
  } else if (permissions.length === 0) {
    return "Hasn't asked for anything.";
  } else {
    const allowed = permissions.filter((each) => each.allowed).length;
    return `Allowed ${allowed} of ${permissions.length}`;
  }
};

const groupsStyles = stack({ gap: 7 });

// The rows space themselves too.
const switchesStyles = css({ marginBlock: -2 });

const nowStyles = css({ color: "muted", fontSize: "sm" });

const unaskedStyles = css({ color: "muted", fontSize: "sm", margin: 0 });
