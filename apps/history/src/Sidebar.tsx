import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { Popover } from "@domicile-desktop/sdk-component-library/Popover";
import { SearchField } from "@domicile-desktop/sdk-component-library/SearchField";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { ActionsProps } from "./Actions";
import { Actions, ActionsMenu } from "./Actions";
import type { FiltersProps } from "./Filters";
import { Filters } from "./Filters";

type Props = FiltersProps &
  ActionsProps & {
    onSearch: (text: string) => void;
    search: string;
  };

/**
 * The search over the calendar and the sites, which scroll, and what to do
 * with the whole history at the foot. In a narrow window it is a row over the
 * list, with buttons beside the search for the rest.
 */
export const Sidebar = ({
  onClearData,
  onImport,
  onSearch,
  search,
  ...filters
}: Props) => (
  <aside aria-label="Find in history" className={sidebarStyles}>
    <div className={searchRowStyles}>
      <div className={searchStyles}>
        <SearchField
          hotkey
          label="Search history"
          onSearch={onSearch}
          search={search}
        />
      </div>
      <div className={openerStyles}>
        <Popover
          align="end"
          label="Days and sites"
          trigger={
            <IconButton label="Days and sites">
              <CalendarDotsIcon size={16} />
            </IconButton>
          }
        >
          <div className={popoverStyles}>
            <Filters {...filters} />
          </div>
        </Popover>
        <ActionsMenu onClearData={onClearData} onImport={onImport} />
      </div>
    </div>
    <div className={filtersStyles}>
      <Filters {...filters} />
    </div>
    <div className={actionsStyles}>
      <Actions onClearData={onClearData} onImport={onImport} />
    </div>
  </aside>
);

/** As `App`'s: too narrow for the list beside the sidebar. */
const NARROW = "@container (max-width: 42rem)";

const sidebarStyles = flex({
  [NARROW]: { borderInlineEnd: "none", paddingBlockEnd: 0 },
  borderInlineEnd: "1px solid {colors.divider}",
  direction: "column",
  gap: 5,
  minBlockSize: 0,
  padding: 3,
});

const searchRowStyles = flex({ align: "center", gap: 2 });

const searchStyles = css({ flexGrow: 1, minInlineSize: 0 });

const openerStyles = css({
  [NARROW]: { display: "flex" },
  display: "none",
});

// Reaches the sidebar's edge, so its scrollbar is there and not on the days.
const filtersStyles = css({
  [NARROW]: { display: "none" },
  flexGrow: 1,
  marginInlineEnd: -3,
  minBlockSize: 0,
  overflowY: "auto",
  paddingInlineEnd: 3,
});

const actionsStyles = css({
  [NARROW]: { display: "none" },
  borderBlockStart: "1px solid {colors.divider}",
  paddingBlockStart: 2,
});

const popoverStyles = css({ inlineSize: 56 });
