import { useState } from "react";

import { Sprite } from "./Sprite";
import { HOUSE, LETTER, TRASH } from "./sprites";

type Props = {
  /** How many notifications wait to be read. */
  letters: number;
  onHome: () => void;
  onLetters: () => void;
  onTrash: () => void;
  /** Whether a window dragged now would be closed. */
  overTrash: boolean;
};

/** The desktop's pictures. One press picks one, and two open it. */
export const DesktopIcons = ({
  letters,
  onHome,
  onLetters,
  onTrash,
  overTrash,
}: Props) => {
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const icons = [
    { name: "Home", open: onHome, rows: HOUSE },
    {
      name: letters === 0 ? "Letters" : `Letters (${letters})`,
      open: onLetters,
      rows: LETTER,
    },
    { name: "Trash", open: onTrash, rows: TRASH },
  ];
  return (
    <div className="icons">
      {icons.map(({ name, open, rows }) => (
        <button
          data-picked={name === picked || (name === "Trash" && overTrash)}
          data-trash={name === "Trash" ? "" : undefined}
          key={name}
          onBlur={() => {
            setPicked(undefined);
          }}
          onClick={(event) => {
            setPicked(name);
            // Enter or Space, which has no second press.
            if (event.detail === 0) {
              open();
            }
          }}
          onDoubleClick={open}
          type="button"
        >
          <Sprite rows={rows} scale={4} />
          <span>{name}</span>
        </button>
      ))}
    </div>
  );
};
