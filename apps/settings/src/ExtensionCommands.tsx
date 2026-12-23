import { useState } from "react";

import type { ExtensionCommand, ExtensionSettings } from "./host";
import { SettingRow } from "./SettingRow";
import { TextSetting } from "./TextSetting";

type CommandKeys = NonNullable<ExtensionSettings["commands"]>;

type Props = {
  commands: readonly ExtensionCommand[];
  /** The keys the config gives them, which show over what the engine says. */
  configured: CommandKeys;
  /** Whether the config can change. */
  configurable: boolean;
  /** Gives command `name` these keys, or none for "". Fails if it can't. */
  onChange: (name: string, keys: string) => Promise<void>;
};

/** The keys of each of an extension's commands. */
export const ExtensionCommands = ({
  commands,
  configurable,
  configured,
  onChange,
}: Props) =>
  commands.map((command) => (
    <CommandRow
      command={command}
      disabled={!configurable && configured[command.name] !== undefined}
      key={command.name}
      keys={configured[command.name] ?? command.keys}
      onChange={(keys) => onChange(command.name, keys)}
    />
  ));

type CommandRowProps = {
  command: ExtensionCommand;
  keys: string;
  disabled: boolean;
  onChange: (keys: string) => Promise<void>;
};

/** One command's keys, and who holds them when it can't have them. */
const CommandRow = ({ command, disabled, keys, onChange }: CommandRowProps) => {
  /** Why the keys typed last were refused. */
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const { blocked } = command;
  const title = titleOf(command);
  return (
    <SettingRow
      divided={false}
      hint={
        refused ??
        (blocked === undefined
          ? undefined
          : `${blocked.keys} is taken by ${blocked.holder}`)
      }
      title={title}
    >
      <TextSetting
        disabled={disabled}
        label={`Keys for ${title}`}
        onCommit={(typed) => {
          onChange(typed.trim()).then(
            () => {
              setRefused(undefined);
            },
            (error: unknown) => {
              setRefused(
                error instanceof Error ? error.message : String(error),
              );
            },
          );
          return true;
        }}
        placeholder="None"
        value={keys}
        width={44}
      />
    </SettingRow>
  );
};

/** What a command does. An extension's action has no description of its own. */
const titleOf = ({ description, name }: ExtensionCommand) => {
  if (description !== "") {
    return description;
  } else if (name.startsWith("_execute_")) {
    return "Activate the extension";
  } else {
    return name;
  }
};
