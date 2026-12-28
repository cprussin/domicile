import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { Menu } from "@domicile-desktop/sdk-component-library/Menu";
import { NavItem } from "@domicile-desktop/sdk-component-library/NavItem";
import { BroomIcon } from "@phosphor-icons/react/dist/ssr/Broom";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/ssr/DotsThree";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/ssr/DownloadSimple";

import { flex } from "../styled-system/patterns";

export type ActionsProps = {
  onClearData: () => void;
  onImport: () => void;
};

/** What the page does to the whole history, as rows of the sidebar. */
export const Actions = ({ onClearData, onImport }: ActionsProps) => (
  <div className={rootStyles}>
    <NavItem
      current={false}
      icon={<DownloadSimpleIcon size={16} />}
      onClick={onImport}
    >
      Import
    </NavItem>
    <NavItem
      current={false}
      icon={<BroomIcon size={16} />}
      onClick={onClearData}
    >
      Clear browsing data
    </NavItem>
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
