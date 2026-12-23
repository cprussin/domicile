import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import { AddingFilm } from "./useAddFilm";

type Props = {
  adding: AddingFilm;
  /** Whether the film shows on the glass. */
  previewed: boolean;
  onCancel: () => void;
  onSave: (name: string) => void;
};

/** Over the glass, asks for a click on clear film and then for its name. */
export const AddFilm = ({ adding, onCancel, onSave, previewed }: Props) => {
  switch (adding) {
    case AddingFilm.Clicking: {
      return (
        <div className={barStyles}>
          <span className={wordsStyles}>
            {previewed
              ? "Click a piece of clear film, such as the gap between two frames."
              : "Press Preview, then click a piece of clear film."}
          </span>
          <Button onClick={onCancel} size="sm" variant="ghost">
            Cancel
          </Button>
        </div>
      );
    }
    case AddingFilm.Naming: {
      return <NameFilm onCancel={onCancel} onSave={onSave} />;
    }
  }
};

const NameFilm = ({ onCancel, onSave }: Pick<Props, "onCancel" | "onSave">) => {
  const [name, setName] = useState("");
  return (
    <form
      className={barStyles}
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() !== "") {
          onSave(name.trim());
        }
      }}
    >
      <span className={wordsStyles}>
        Name this film
        <span className={hintStyles}>
          Keeps its tint and tones for the next roll.
        </span>
      </span>
      <Input
        aria-label="Film name"
        autoFocus
        onChange={(event) => {
          setName(event.target.value);
        }}
        placeholder="Gold 200"
        size="sm"
        value={name}
        width={36}
      />
      <Button size="sm" type="submit" variant="accent">
        Save
      </Button>
      <Button onClick={onCancel} size="sm" variant="ghost">
        Cancel
      </Button>
    </form>
  );
};

const barStyles = flex({
  align: "center",
  backgroundColor: "accentTint",
  borderRadius: "xl",
  flexShrink: 0,
  fontSize: "sm",
  gap: 2,
  paddingBlock: 2.5,
  paddingInlineEnd: 2.5,
  paddingInlineStart: 4,
  wrap: "wrap",
});

const wordsStyles = flex({
  direction: "column",
  flex: "1 1 0",
  gap: 0.5,
  minInlineSize: 40,
});

const hintStyles = css({ color: "muted", fontSize: "ui" });
