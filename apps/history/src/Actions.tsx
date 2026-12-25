import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { Menu } from "@domicile-desktop/sdk-component-library/Menu";
import { BroomIcon } from "@phosphor-icons/react/dist/ssr/Broom";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/ssr/DotsThree";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr/DownloadSimple";

import { flex, hstack } from "../styled-system/patterns";

export type ActionsProps = {
  onClearData: () => void;
  onImport: () => void;
};

/** What the page does to the whole history, as rows of the sidebar. */
export const Actions = ({ onClearData, onImport }: ActionsProps) => (
  <div className={rootStyles}>
    <button className={actionStyles} onClick={onImport} type="button">
      <DownloadSimpleIcon size={16} />
      Import
    </button>
    <button className={actionStyles} onClick={onClearData} type="button">
      <BroomIcon size={16} />
      Clear browsing data
    </button>
  </div>
);

/** `Actions` behind one button, for a window too narrow for the sidebar. */
export const ActionsMenu = ({ onClearData, onImport }: ActionsProps) => (
  <Menu
    trigger={
      <IconButton label="More actions">
        <DotsThreeIcon size={16} weight="bold" />
      </IconButton>
    }
  >
    <Menu.Item icon={<DownloadSimpleIcon />} onClick={onImport}>
      Import
    </Menu.Item>
    <Menu.Item icon={<BroomIcon />} onClick={onClearData}>
      Clear browsing data
    </Menu.Item>
  </Menu>
);

const rootStyles = flex({ direction: "column", gap: 0.5 });

const actionStyles = hstack({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
  "& svg": { color: "muted", flexShrink: 0 },
  backgroundColor: { _hover: "fillSubtle", base: "transparent" },
  blockSize: 8.5,
  borderRadius: "lg",
  borderStyle: "none",
  color: "foreground",
  cursor: "pointer",
  font: "inherit",
  fontSize: "ui",
  gap: 2.5,
  inlineSize: "100%",
  paddingInline: 2.5,
  textAlign: "start",
});
