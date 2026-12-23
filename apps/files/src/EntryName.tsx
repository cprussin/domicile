import { stemEnd } from "@domicile-desktop/sdk-component-library/file-stem";
import { Input } from "@domicile-desktop/sdk-component-library/Input";

import { useRef } from "react";

import { css } from "../styled-system/css";
import type { Entry } from "./entry";
import { EntryKind } from "./entry";
import { Marked } from "./Found";
import type { FileAct } from "./file-act";

type Props = {
  entry: Entry;
  naming: boolean;
  /** Marked in it. */
  words?: readonly string[] | undefined;
  onName: FileAct["onName"];
};

/** A file's name, or while `naming` a field for a new one. */
export const EntryName = ({ entry, naming, onName, words = [] }: Props) =>
  naming ? (
    <NameField entry={entry} onName={onName} />
  ) : (
    <Marked text={entry.name} words={words} />
  );

const NameField = ({ entry, onName }: Pick<Props, "entry" | "onName">) => {
  const { kind, name } = entry;
  const canceled = useRef(false);
  const named = (typed: string) => {
    const next = typed.trim();
    onName(
      entry,
      canceled.current || next === "" || next === name ? undefined : next,
    );
  };
  return (
    <span className={fieldStyles}>
      <Input
        aria-label="Name"
        defaultValue={name}
        onBlur={({ currentTarget }) => {
          named(currentTarget.value);
        }}
        onKeyDown={({ currentTarget, key }) => {
          if (key === "Enter") {
            currentTarget.blur();
          } else if (key === "Escape") {
            canceled.current = true;
            currentTarget.blur();
          }
        }}
        ref={focusStem(kind === EntryKind.Folder ? name.length : stemEnd(name))}
        size="sm"
      />
    </span>
  );
};

/** Focuses the field as it appears, with the name but not its ending picked. */
const focusStem = (end: number) => (input: HTMLInputElement | null) => {
  if (input !== null && document.activeElement !== input) {
    input.focus();
    input.setSelectionRange(0, end);
  }
};

const fieldStyles = css({
  display: "block",
  inlineSize: "100%",
  minInlineSize: 0,
});
