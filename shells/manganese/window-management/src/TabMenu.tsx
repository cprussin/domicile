import { ContextMenu } from "@domicile-desktop/sdk-component-library/ContextMenu";

import { privateMark } from "./private-mark";
import { ClosedKind } from "./recently-closed";
import type { Point } from "./settle";
import type { StripPlace, TabLayout } from "./tree/frames";
import { Layout } from "./tree/node";
import { WindowIcon } from "./WindowIcon";
import type { ShellWindow, WindowName } from "./window";
import { duplicates, WindowKind } from "./window";

type Props = {
  /** Where the click was, in the viewport's CSS pixels. */
  at: Point;
  /** Closes each window in `ids`. */
  onClose: (ids: readonly string[]) => void;
  /** It closed: chosen from, or put away with Escape or a press outside. */
  onDismiss: () => void;
  onDuplicate: () => void;
  onReload: () => void;
  onReopen: () => void;
  /** Shows window `beside` in the tab too, side by side. */
  onSplit: (beside: string) => void;
  /** Which kind of window `reopen` brings back, or `undefined` for none. */
  reopens: ClosedKind | undefined;
  /** The strip's other tabs, which it can share a tab with. */
  splitsWith: readonly WindowName[];
  /** The tab's place in its strip, or `undefined` for a window's own bar. */
  strip: Pick<StripPlace, "group"> | undefined;
  tabbed: TabLayout | undefined;
  /** The window whose tab was clicked. */
  window: ShellWindow;
};

/** A tab's context menu, as Chrome's. Only a page can reload or duplicate. */
export const TabMenu = ({
  at,
  onClose,
  onDismiss,
  onDuplicate,
  onReload,
  onReopen,
  onSplit,
  reopens,
  splitsWith,
  strip,
  tabbed,
  window,
}: Props) => {
  // In the strip's order, so what follows this window is on the tabs after it.
  const inStrip = strip?.group.windows ?? [window.id];
  const others = inStrip.filter((id) => id !== window.id);
  const after = inStrip.slice(inStrip.indexOf(window.id) + 1);
  return (
    <ContextMenu
      at={at}
      label="Tab"
      onOpenChange={(open) => {
        if (!open) {
          onDismiss();
        }
      }}
      open
    >
      {window.kind === WindowKind.Browser && (
        <>
          <ContextMenu.Item onClick={onReload}>Reload</ContextMenu.Item>
          <ContextMenu.Item
            disabled={!duplicates(window)}
            onClick={onDuplicate}
          >
            Duplicate
          </ContextMenu.Item>
        </>
      )}
      <ContextMenu.Submenu
        disabled={splitsWith.length === 0}
        label="Split with"
      >
        {splitsWith.map(({ icon, id, isPrivate, title }) => (
          <ContextMenu.Item
            icon={<WindowIcon icon={icon} isPrivate={isPrivate} key={icon} />}
            key={id}
            onClick={() => {
              onSplit(id);
            }}
          >
            <span {...privateMark(isPrivate)}>{title}</span>
          </ContextMenu.Item>
        ))}
      </ContextMenu.Submenu>
      <ContextMenu.Separator />
      <ContextMenu.Item
        onClick={() => {
          onClose([window.id]);
        }}
      >
        Close
      </ContextMenu.Item>
      <ContextMenu.Item
        disabled={others.length === 0}
        onClick={() => {
          onClose(others);
        }}
      >
        Close other tabs
      </ContextMenu.Item>
      <ContextMenu.Item
        disabled={after.length === 0}
        onClick={() => {
          onClose(after);
        }}
      >
        {tabbed === Layout.Stacking
          ? "Close tabs below"
          : "Close tabs to the right"}
      </ContextMenu.Item>
      <ContextMenu.Separator />
      <ContextMenu.Item disabled={reopens === undefined} onClick={onReopen}>
        {reopens === ClosedKind.App
          ? "Reopen closed window"
          : "Reopen closed tab"}
      </ContextMenu.Item>
    </ContextMenu>
  );
};
