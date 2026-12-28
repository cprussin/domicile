import type { Permission } from "@domicile-desktop/sdk/permission";
import { useId } from "react";

import { css } from "../../styled-system/css";
import { flex, stack } from "../../styled-system/patterns";
import { Switch } from "../Switch/Switch";
import "../stylesheet";
import { ShellPermissionIcon } from "./ShellPermissionIcon";
import {
  allowsNearlyEverything,
  shellPermissionWords,
} from "./shell-permission-words";

type Props = {
  checked: boolean;
  disabled?: boolean | undefined;
  onCheckedChange: (checked: boolean) => void;
  permission: Permission;
  /** Why the shell wants it, in the shell's own words, and whose they are. */
  says?: { reason: string; shell: string } | undefined;
  /** The origin of the one website it is for. */
  site?: string | undefined;
};

/**
 * A permission a shell may have, in plain words, with the switch that allows
 * it. One that allows nearly everything is in the warning color.
 */
export const ShellPermissionRow = ({
  checked,
  disabled,
  onCheckedChange,
  permission,
  says,
  site,
}: Props) => {
  const meaningId = useId();
  const { does, means } = shellPermissionWords({ permission, site });
  return (
    <div
      className={rowStyles}
      data-warning={allowsNearlyEverything(permission) ? "" : undefined}
    >
      <span className={iconStyles}>
        <ShellPermissionIcon permission={permission} size={22} />
      </span>
      <div className={textStyles}>
        <span className={doesStyles}>{does}</span>
        <span className={meansStyles} id={meaningId}>
          {means}
        </span>
        {says !== undefined && (
          <span className={saysStyles}>
            {says.shell} says: “{says.reason}”
          </span>
        )}
      </div>
      <Switch
        aria-describedby={meaningId}
        checked={checked}
        disabled={disabled}
        hideLabel
        label={does}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
};

const rowStyles = flex({
  "&:not(:first-child)": { borderBlockStart: "1px solid {colors.divider}" },
  align: "center",
  gap: 3.5,
  paddingBlock: 3,
});

const iconStyles = css({
  "[data-warning] > &": { color: "warning" },
  alignSelf: "flex-start",
  color: "muted",
  display: "flex",
  paddingBlockStart: 0.5,
});

const textStyles = stack({ flex: 1, gap: 0.5, minInlineSize: 0 });

const doesStyles = css({
  "[data-warning] &": { color: "warning" },
  color: "foreground",
  fontSize: "md",
  fontWeight: "semibold",
  // A website's name can be any length, and shows whole: cut, it could read as
  // another's.
  overflowWrap: "anywhere",
});

const meansStyles = css({ color: "foreground", fontSize: "sm" });

// The shell writes these, so they can be any length.
const saysStyles = css({
  color: "muted",
  fontSize: "sm",
  lineClamp: 3,
  overflowWrap: "anywhere",
});
