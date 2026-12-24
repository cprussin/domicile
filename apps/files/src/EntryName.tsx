import { stemEnd } from "@domicile-desktop/sdk-component-library/file-stem";
import { Input } from "@domicile-desktop/sdk-component-library/Input";

import { useRef } from "react";

import { css } from "../styled-system/css";
import type { Entry } from "./entry";
import { EntryKind } from "./entry";
import { Marked } from "./Found";
import type { FileAct } from "./file-act";

/** What a new name starts with picked, or where typing adds to the old one. */
export enum Caret {
  All,
  End,
  Start,
  /** The name but its ending. */
  Stem,
  /** Just before the ending. */
  StemEnd,
}

/** What turns the text after it around: "evil\u202Egpj.exe" ends in ".jpg". */
const TURNS = /[\u202A-\u202E\u2066-\u2069]/g;

type Props = {
  entry: Entry;
  /** How its new name starts, while it is given one. */
  naming: Caret | undefined;
  /** Marked in it. */
  words?: readonly string[] | undefined;
  onName: FileAct["onName"];
};

/** A file's name, or while `naming` a field for a new one. */
export const EntryName = ({ entry, naming, onName, words = [] }: Props) =>
  naming === undefined ? (
    <Marked text={entry.name.replaceAll(TURNS, "\uFFFD")} words={words} />
  ) : (
    <NameField caret={naming} entry={entry} onName={onName} />
  );

const NameField = ({
  caret,
  entry,
  onName,
}: Pick<Props, "entry" | "onName"> & { caret: Caret }) => {
  const { kind, name } = entry;
  const canceled = useRef(false);
  // A field drops the line ends a name can have, so its own is not enough.
  const typed = useRef(false);
  const named = (value: string) => {
    const next = value.trim();
    const kept = !typed.current || next === "" || next === name;
    onName(entry, canceled.current || kept ? undefined : next);
  };
  return (
    <span className={fieldStyles}>
      <Input
        aria-label="Name"
        defaultValue={name}
        onBlur={({ currentTarget }) => {
          named(currentTarget.value);
        }}
        onChange={() => {
          typed.current = true;
        }}
        onKeyDown={({ currentTarget, key }) => {
          if (key === "Enter") {
            currentTarget.blur();
          } else if (key === "Escape") {
            canceled.current = true;
            currentTarget.blur();
          }
        }}
        ref={focusFrom(
          ...pickOf(
            caret,
            name.length,
            kind === EntryKind.Folder ? name.length : stemEnd(name),
          ),
        )}
        size="sm"
      />
    </span>
  );
};

/** Where what `caret` picks starts and ends, in a name whose ending is at `stem`. */
const pickOf = (
  caret: Caret,
  end: number,
  stem: number,
): readonly [number, number] => {
  switch (caret) {
    case Caret.All: {
      return [0, end];
    }
    case Caret.End: {
      return [end, end];
    }
    case Caret.Start: {
      return [0, 0];
    }
    case Caret.Stem: {
      return [0, stem];
    }
    case Caret.StemEnd: {
      return [stem, stem];
    }
  }
};

/** Focuses the field as it appears, with `start` to `end` picked. */
const focusFrom =
  (start: number, end: number) => (input: HTMLInputElement | null) => {
    if (input !== null && document.activeElement !== input) {
      input.focus();
      input.setSelectionRange(start, end);
    }
  };

const fieldStyles = css({
  display: "block",
  inlineSize: "100%",
  minInlineSize: 0,
});
