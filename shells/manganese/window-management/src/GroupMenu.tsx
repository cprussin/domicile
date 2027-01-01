import { ContextMenu } from "@domicile-desktop/sdk-component-library/ContextMenu";

import type { Point } from "./settle";

type Props = {
  /** Where the click was, in the viewport's CSS pixels. */
  at: Point;
  /** Closes every window in the group. */
  onClose: () => void;
  /** It closed: chosen from, or put away with Escape or a press outside. */
  onDismiss: () => void;
  /** Puts the group's tabs in its place in the strip. */
  onSeparate: () => void;
};

/** The context menu of a tab holding a group, such as a split of two. */
export const GroupMenu = ({ at, onClose, onDismiss, onSeparate }: Props) => (
  <ContextMenu
    at={at}
    label="Group"
    onOpenChange={(open) => {
      if (!open) {
        onDismiss();
      }
    }}
    open
  >
    <ContextMenu.Item onClick={onSeparate}>Separate into tabs</ContextMenu.Item>
    <ContextMenu.Separator />
    <ContextMenu.Item onClick={onClose}>Close</ContextMenu.Item>
  </ContextMenu>
);
