import type { Point } from "@domicile-desktop/sdk-component-library/ContextMenu";
import { ContextMenu } from "@domicile-desktop/sdk-component-library/ContextMenu";
import type { DragEvent, ReactNode } from "react";
import { useState } from "react";

import { css } from "../styled-system/css";
import type { PinAct } from "./usePins";

/** Marks a drag as a pinned folder's. What it is stays in the window. */
const TYPE = "application/x-domicile-pin";

type Props = {
  act: PinAct;
  /** The button that goes to it. */
  children: ReactNode;
  /** The path of the one being dragged, if one is. */
  dragged: string | undefined;
  label: string;
  onDragged: (path: string | undefined) => void;
  path: string;
  /** Every one pinned, in order. */
  pinned: readonly string[];
};

/** A pinned folder in the sidebar: dragged into order, with a menu. */
export const PinItem = ({
  act,
  children,
  dragged,
  label,
  onDragged,
  path,
  pinned,
}: Props) => {
  const [menu, setMenu] = useState<{ at: Point; open: boolean } | undefined>(
    undefined,
  );
  const [over, setOver] = useState(false);
  const index = pinned.indexOf(path);
  const [before, after] = [pinned[index - 1], pinned[index + 1]];
  /** Which side of this one the one dragged would go. */
  const moving =
    dragged === undefined || dragged === path
      ? undefined
      : sideOf(pinned.indexOf(dragged), index);
  const moveTo = (target: string | undefined) => {
    if (target !== undefined) {
      act.onMove(path, target);
    }
  };
  const onDragOver = (event: DragEvent) => {
    // Files dragged here go in the folder instead.
    if (dragged !== undefined) {
      event.preventDefault();
      setOver(true);
    }
  };
  return (
    <>
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions: the button in it is what the keyboard reaches, and the menu moves it too */}
      <div
        className={pinStyles}
        data-moving={over ? moving : undefined}
        draggable
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ at: { x: event.clientX, y: event.clientY }, open: true });
        }}
        onDragEnd={() => {
          onDragged(undefined);
        }}
        onDragEnter={onDragOver}
        onDragLeave={() => {
          setOver(false);
        }}
        onDragOver={onDragOver}
        onDragStart={({ dataTransfer }) => {
          dataTransfer.effectAllowed = "move";
          dataTransfer.setData(TYPE, path);
          onDragged(path);
        }}
        onDrop={(event) => {
          if (dragged !== undefined) {
            event.preventDefault();
            setOver(false);
            act.onMove(dragged, path);
          }
        }}
      >
        {children}
      </div>
      {menu !== undefined && (
        <ContextMenu
          at={menu.at}
          label={`Actions for ${label}`}
          onOpenChange={(open) => {
            setMenu({ ...menu, open });
          }}
          onOpenChangeComplete={(open) => {
            if (!open) {
              setMenu(undefined);
            }
          }}
          open={menu.open}
        >
          <ContextMenu.Item
            disabled={before === undefined}
            onClick={() => {
              moveTo(before);
            }}
          >
            Move up
          </ContextMenu.Item>
          <ContextMenu.Item
            disabled={after === undefined}
            onClick={() => {
              moveTo(after);
            }}
          >
            Move down
          </ContextMenu.Item>
          <ContextMenu.Separator />
          <ContextMenu.Item
            onClick={() => {
              act.onUnpin(path);
            }}
          >
            Unpin from sidebar
          </ContextMenu.Item>
        </ContextMenu>
      )}
    </>
  );
};

const sideOf = (from: number, to: number) => (from < to ? "after" : "before");

/** A line on the side the one dragged would go. */
const pinStyles = css({
  "&[data-moving=after]": { boxShadow: "0 2px 0 {colors.accent}" },
  "&[data-moving=before]": { boxShadow: "0 -2px 0 {colors.accent}" },
});
