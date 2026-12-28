import type { Permission } from "@domicile-desktop/sdk/permission";
import { ShellPermissionIcon } from "@domicile-desktop/sdk-component-library/ShellPermissionIcon";
import { SHELL_PERMISSION_WORDS } from "@domicile-desktop/sdk-component-library/shell-permission-words";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { useState } from "react";

import { css } from "../styled-system/css";
import { flex, stack } from "../styled-system/patterns";
import { Reveal } from "./Reveal";

type Props = { permissions: readonly Permission[] };

/**
 * What a shell may do by running at all, folded away. It has no switches: the
 * user is only told.
 */
export const EverydayList = ({ permissions }: Props) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={sectionStyles}>
      <button
        aria-expanded={open}
        className={foldStyles}
        onClick={() => {
          setOpen(!open);
        }}
        type="button"
      >
        Allowed automatically ({permissions.length})
        <CaretDownIcon aria-hidden className={caretStyles} size={18} />
      </button>
      <Reveal shown={open}>
        <ul className={listStyles}>
          {tellingFirst(permissions).map((permission) => (
            <li className={rowStyles} key={permission}>
              <span className={iconStyles}>
                <ShellPermissionIcon permission={permission} size={22} />
              </span>
              <div className={textStyles}>
                <span className={doesStyles}>
                  {SHELL_PERMISSION_WORDS[permission].does}
                </span>
                <span className={meansStyles}>
                  {SHELL_PERMISSION_WORDS[permission].means}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </Reveal>
    </div>
  );
};

/** The everyday permissions that reach what is the user's own. */
const TELLING: ReadonlySet<Permission> = new Set([
  "browser",
  "downloads",
  "extensions",
  "links",
  "search-files",
]);

/** `permissions`, so that a shell can't list what matters most last. */
const tellingFirst = (
  permissions: readonly Permission[],
): readonly Permission[] => [
  ...permissions.filter((permission) => TELLING.has(permission)),
  ...permissions.filter((permission) => !TELLING.has(permission)),
];

const sectionStyles = css({
  "&:not(:first-child)": { borderBlockStart: "1px solid {colors.divider}" },
});

const foldStyles = flex({
  _focusVisible: { outline: "2px solid {colors.accent}", outlineOffset: -2 },
  align: "center",
  borderRadius: "md",
  color: "foreground",
  cursor: "pointer",
  fontSize: "md",
  fontWeight: "semibold",
  gap: 3.5,
  inlineSize: "full",
  justify: "space-between",
  minBlockSize: 13,
  textAlign: "start",
});

const caretStyles = css({
  "[aria-expanded=true] > &": { rotate: "180deg" },
  color: "muted",
  flexShrink: 0,
  transition: "rotate {durations.slow} {easings.outQuart}",
});

const listStyles = css({ paddingBlockEnd: 2 });

const rowStyles = flex({ gap: 3.5, paddingBlock: 2 });

const iconStyles = css({
  color: "muted",
  display: "flex",
  paddingBlockStart: 0.5,
});

const textStyles = stack({ flex: 1, gap: 0.5, minInlineSize: 0 });

const doesStyles = css({ color: "foreground", fontSize: "md" });

const meansStyles = css({ color: "muted", fontSize: "sm" });
