import type { AppMenuEntry } from "@domicile-desktop/sdk/app-menu";
import { MenuEntryKind } from "@domicile-desktop/sdk/app-menu";
import type { ReactNode, SyntheticEvent } from "react";
import { css } from "../styled-system/css";

type Props = {
  /** Where the click was, in CSS pixels from the page's top left. */
  at: { x: number; y: number };
  /** Its {@link AgentMenuItem}s, and {@link AgentMenuEntries}. */
  children: ReactNode;
  /** What the menu is called, to assistive technology. */
  label: string;
  /** An item was pressed: one that was chosen, or the one that only closes. */
  onClose: () => void;
};

/**
 * A menu an agent opened in a window the user isn't in, drawn over its page.
 *
 * `ContextMenu` takes the keyboard and every press on the desk while open, and
 * draws over all of it. This one leaves the user's keyboard and focus where
 * they are, and shows only where its window does. The agent presses its items
 * by ref.
 */
export const AgentMenu = ({ at, children, label, onClose }: Props) => (
  // The rows and columns before the menu shrink where it would not fit.
  <div
    className={overlayStyles}
    style={{
      gridTemplateColumns: `minmax(0, ${String(at.x)}px) max-content`,
      gridTemplateRows: `minmax(0, ${String(at.y)}px) minmax(0, max-content)`,
    }}
  >
    {/* biome-ignore lint/a11y/useKeyWithClickEvents: a key presses an item, which is a button and clicks */}
    <div
      aria-label={label}
      className={menuStyles}
      onClick={onClose}
      // Or the press focuses the item, and the window with it.
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      // Or the window takes the press or the pointer as the user's; see
      // `WindowFrame`.
      onPointerDown={kept}
      onPointerOver={kept}
      role="menu"
      tabIndex={-1}
    >
      {children}
      <hr className={separatorStyles} />
      <AgentMenuItem>Close menu</AgentMenuItem>
    </div>
  </div>
);

type ItemProps = {
  /** Whether it is on, for one that is a check box. */
  checked?: boolean | undefined;
  children: ReactNode;
  disabled?: boolean | undefined;
  onClick?: (() => void) | undefined;
};

/** One thing the menu can do. */
export const AgentMenuItem = ({
  checked,
  children,
  disabled = false,
  onClick,
}: ItemProps) => (
  <button
    className={itemStyles}
    disabled={disabled}
    onClick={onClick}
    tabIndex={-1}
    type="button"
    {...(checked === undefined
      ? { role: "menuitem" }
      : { "aria-checked": checked, role: "menuitemcheckbox" })}
  >
    {children}
  </button>
);

type EntriesProps = {
  entries: readonly AppMenuEntry[];
  onChoose: (id: number) => void;
};

/** An app's or extensions' entries, with each submenu's laid out in place. */
export const AgentMenuEntries = ({ entries, onChoose }: EntriesProps) =>
  entries.map((entry) => {
    if (entry.kind === MenuEntryKind.Separator) {
      return <hr className={separatorStyles} key={entry.id} />;
    } else if (entry.submenu === undefined) {
      return (
        <AgentMenuItem
          checked={entry.toggle?.checked}
          disabled={!entry.enabled}
          key={entry.id}
          onClick={() => {
            onChoose(entry.id);
          }}
        >
          {entry.label}
        </AgentMenuItem>
      );
    } else {
      return (
        <div aria-label={entry.label} key={entry.id} role="group">
          <AgentMenuEntries
            entries={entry.enabled ? entry.submenu : []}
            onChoose={onChoose}
          />
        </div>
      );
    }
  });

/** Leaves the event with the menu. */
const kept = (event: SyntheticEvent): void => {
  event.stopPropagation();
};

// Lets every press beside the menu through to the page.
const overlayStyles = css({
  display: "grid",
  inset: 0,
  overflow: "clip",
  pointerEvents: "none",
  position: "absolute",
});

// As `ContextMenu`'s popup.
const menuStyles = css({
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "md",
  boxShadow: "lifted",
  color: "foreground",
  display: "flex",
  flexDirection: "column",
  gridColumnStart: 2,
  gridRowStart: 2,
  minInlineSize: "{spacing.56}",
  overflowY: "auto",
  paddingBlock: 1,
  pointerEvents: "auto",
});

const itemStyles = css({
  _disabled: { color: "muted", cursor: "not-allowed", opacity: "disabled" },
  _hover: { backgroundColor: "fill" },
  cursor: "pointer",
  flexShrink: 0,
  fontSize: "sm",
  paddingBlock: 1.5,
  paddingInline: 3,
  textAlign: "start",
});

const separatorStyles = css({
  backgroundColor: "border",
  blockSize: "1px",
  borderStyle: "none",
  flexShrink: 0,
  marginBlock: 1,
});
