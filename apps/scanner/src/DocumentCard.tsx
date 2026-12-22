import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { Menu } from "@domicile-desktop/sdk-component-library/Menu";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/ssr/DotsThree";
import type { DragEvent, ReactNode } from "react";
import { useState } from "react";

import { css } from "../styled-system/css";
import { flex, grid } from "../styled-system/patterns";

type Props = {
  name: string;
  /** How many pages it has, in words. */
  count: string;
  saved: boolean;
  /** Whether a drop on the card adds to it. */
  isTarget: boolean;
  /** Whether pages are shown large. */
  large: boolean;
  /** What can be done to the document, if it is one. */
  actions?: Actions | undefined;
  onName: (name: string) => void;
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
  /** Its pages. */
  children: ReactNode;
};

type Actions = {
  onSave: () => void;
  onPickAll: () => void;
  /** Adds it to the one above, if there is one. */
  onJoin: (() => void) | undefined;
  onRemove: () => void;
};

/** One document: its name, to change in place, and its pages. */
export const DocumentCard = ({
  actions,
  children,
  count,
  isTarget,
  large,
  name,
  onDragOver,
  onDrop,
  onName,
  saved,
}: Props) => (
  // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the menus move pages without a drag
  <section
    aria-label={name}
    className={cardStyles}
    data-target={isTarget ? "" : undefined}
    onDragOver={onDragOver}
    onDrop={onDrop}
  >
    <header className={headStyles}>
      <NameField name={name} onName={onName} />
      <span className={countStyles}>
        {count}
        {saved && ", saved"}
      </span>
      {actions !== undefined && (
        <Menu
          trigger={
            <IconButton label={`Actions for ${name}`}>
              <DotsThreeIcon size={20} weight="bold" />
            </IconButton>
          }
        >
          <Menu.Item onClick={actions.onSave}>
            Save only this document
          </Menu.Item>
          <Menu.Item onClick={actions.onPickAll}>Select all pages</Menu.Item>
          <Menu.Item
            disabled={actions.onJoin === undefined}
            onClick={actions.onJoin}
          >
            Join with the one above
          </Menu.Item>
          <Menu.Separator />
          <Menu.Item onClick={actions.onRemove}>Remove</Menu.Item>
        </Menu>
      )}
    </header>
    <div className={pagesStyles} data-large={large ? "" : undefined}>
      {children}
    </div>
  </section>
);

/** The name, taken when the field is left or on Enter. */
const NameField = ({ name, onName }: Pick<Props, "name" | "onName">) => {
  const [typed, setTyped] = useState<string>();
  return (
    <input
      aria-label="Document name"
      className={nameStyles}
      onBlur={() => {
        if (typed !== undefined && typed !== name) {
          onName(typed);
        }
        setTyped(undefined);
      }}
      onChange={(event) => {
        setTyped(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
      }}
      value={typed ?? name}
    />
  );
};

const cardStyles = grid({
  "&[data-target]": { borderColor: "accent" },
  backgroundColor: "raised",
  border: "1px solid transparent",
  borderRadius: "xl",
  flexShrink: 0,
  gap: 3,
  gridTemplateColumns: "minmax(0, 1fr)",
  padding: 4,
});

const headStyles = flex({ align: "center", gap: 2 });

const nameStyles = css({
  _focus: { borderColor: "accent" },
  _hover: { borderColor: "border" },
  background: "none",
  border: "1px solid transparent",
  borderRadius: "sm",
  color: "foreground",
  flex: "1 1 {spacing.40}",
  font: "inherit",
  fontWeight: "semibold",
  marginInlineStart: -1,
  minInlineSize: 0,
  outline: "none",
  paddingBlock: 0.5,
  paddingInline: 1,
  textOverflow: "ellipsis",
});

const countStyles = css({ color: "muted", flexShrink: 0, fontSize: "ui" });

const pagesStyles = css({
  "&[data-large]": {
    gridTemplateColumns: "repeat(auto-fill, minmax({spacing.60}, 1fr))",
  },
  columnGap: 4,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax({spacing.32}, 1fr))",
  rowGap: 3,
});
