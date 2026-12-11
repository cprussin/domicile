import { Card } from "@domicile-desktop/sdk-component-library/Card";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Kbd } from "@domicile-desktop/sdk-component-library/Kbd";
import { KeyboardIcon } from "@phosphor-icons/react/dist/ssr/Keyboard";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { useEffect, useState } from "react";

import type { Report } from "../config-editor";
import type { DeskKey } from "../desk-keys";
import { deskKeys, matching } from "../desk-keys";
import type { SettingsHost } from "../host";
import { Page } from "../Page";
import { SettingRow } from "../SettingRow";

type Props = {
  title: string;
  description: string;
  host: SettingsHost;
  report: Report;
};

/**
 * Every key and gesture the running shell binds, mode by mode, each with what
 * it does, found by chord, name or action. Read-only: the keys are the shell's.
 */
export const ShortcutsPage = ({ description, host, report, title }: Props) => {
  const [keys, setKeys] = useState<DeskKey[] | undefined>(undefined);
  const [search, setSearch] = useState("");

  useEffect(() => {
    host.shellKeys().then((shell) => {
      setKeys(deskKeys(shell));
    }, report("Couldn't list the shell's keys"));
  }, [host, report]);

  const shown = keys === undefined ? undefined : matching(keys, search);
  return (
    <Page description={description} title={title}>
      {shown !== undefined && (
        <>
          <Card>
            <Input
              aria-label="Search shortcuts"
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              placeholder="Search by key, name or command"
              size="sm"
              type="search"
              value={search}
            />
          </Card>
          {shown.length === 0 ? (
            <Card>
              <EmptyState
                {...(search.trim() === ""
                  ? {
                      hint: "The shell lists its keys while it runs.",
                      icon: KeyboardIcon,
                      title: "The shell binds no keys",
                    }
                  : {
                      hint: "Try another key or name.",
                      icon: MagnifyingGlassIcon,
                      title: "No key matches",
                    })}
              />
            </Card>
          ) : (
            [...Map.groupBy(shown, ({ mode }) => mode)].map(
              ([mode, inMode]) => (
                <Card key={mode} title={mode}>
                  <div>
                    {inMode.map((key) => (
                      <SettingRow
                        hint={hintOf(key)}
                        key={`${key.chord} ${key.action}`}
                        title={key.description ?? key.action}
                      >
                        <Kbd>{key.chord}</Kbd>
                      </SettingRow>
                    ))}
                  </div>
                </Card>
              ),
            )
          )}
        </>
      )}
    </Page>
  );
};

/** The action's words under its description, and what else the chord runs. */
const hintOf = ({
  action,
  clashes,
  description,
}: DeskKey): string | undefined => {
  const parts = [
    ...(description === undefined ? [] : [action]),
    ...(clashes.length === 0
      ? []
      : [`Also runs ${clashes.join(", ")} in this mode`]),
  ];
  return parts.length === 0 ? undefined : parts.join(" · ");
};
