import type {
  FileChoice,
  FileChooserBody,
  FileChosen,
} from "@domicile-desktop/sdk/portal";
import { FileChooserMode } from "@domicile-desktop/sdk/portal";
import { useState } from "react";

import { css } from "../../styled-system/css";
import { hstack } from "../../styled-system/patterns";
import { Select } from "../Select/Select";
import type { FileRequest } from "./file-request";
import { ChooserMode } from "./file-request";
import type { Folders } from "./folders";
import "../stylesheet";

type Options = {
  body: FileChooserBody;
  folders: Folders;
  onCancel: () => void;
  onChoose: (chosen: FileChosen) => void;
};

/**
 * What a `FilePicker` picks for an application that asks through the
 * FileChooser portal, with the application's own questions beside its buttons.
 */
export const useFileChooser = ({
  body,
  folders,
  onCancel,
  onChoose,
}: Options): FileRequest => {
  const [choices, setChoices] = useState<ReadonlyMap<string, string>>(
    () => new Map(body.choices.map((choice) => [choice.id, choice.initial])),
  );
  return {
    accept: [],
    acceptLabel: body.acceptLabel ?? acceptOf(body.mode),
    cancel: onCancel,
    choose: (paths, filter) => {
      onChoose({ choices, currentFilter: filter, paths });
    },
    controls: (
      <>
        {body.mode === FileChooserMode.SaveFiles && (
          <span
            className={savesStyles}
          >{`Saves ${body.files.join(", ")}`}</span>
        )}
        {body.choices.map((choice) => (
          <Choice
            choice={choice}
            key={choice.id}
            onChange={(value) => {
              setChoices(new Map(choices).set(choice.id, value));
            }}
            value={choices.get(choice.id)}
          />
        ))}
      </>
    ),
    currentFilter: body.currentFilter,
    currentFolder: body.currentFolder,
    filters: body.filters.length === 0 ? undefined : body.filters,
    folders,
    home: body.home,
    mode: chooserModeOf(body),
    suggestedName: body.currentName ?? "",
    title: body.title,
  };
};

/** One of the application's questions: a select of its options, or yes/no. */
const Choice = ({
  choice,
  onChange,
  value,
}: {
  choice: FileChoice;
  onChange: (value: string) => void;
  value: string | undefined;
}) => (
  <span className={choiceStyles}>
    <span aria-hidden={true}>{choice.label}</span>
    <Select
      aria-label={choice.label}
      onValueChange={(picked) => {
        if (picked !== null) {
          onChange(picked);
        }
      }}
      options={
        choice.options.length === 0
          ? YES_NO
          : choice.options.map((option) => ({
              label: option.label,
              value: option.id,
            }))
      }
      value={value}
    />
  </span>
);

/** A boolean choice's answers, as the portal spells them. */
const YES_NO = [
  { label: "No", value: "false" },
  { label: "Yes", value: "true" },
] as const;

/** The picker's mode for what the application asked. */
const chooserModeOf = (body: FileChooserBody): ChooserMode => {
  switch (body.mode) {
    case FileChooserMode.Open:
      return openModeOf(body);
    case FileChooserMode.Save:
      return ChooserMode.Save;
    case FileChooserMode.SaveFiles:
      return ChooserMode.OpenFolder;
  }
};

const openModeOf = (body: FileChooserBody): ChooserMode => {
  if (body.directory) {
    return ChooserMode.OpenFolder;
  } else {
    return body.multiple ? ChooserMode.OpenMultiple : ChooserMode.Open;
  }
};

/** `SaveFiles` picks a folder, but the user is saving. */
const acceptOf = (mode: FileChooserMode): string | undefined =>
  mode === FileChooserMode.SaveFiles ? "Save" : undefined;

const choiceStyles = hstack({
  color: "muted",
  fontSize: "sm",
  gap: 2,
  whiteSpace: "nowrap",
});

const savesStyles = css({ color: "muted", fontSize: "sm" });
