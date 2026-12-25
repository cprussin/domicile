import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { Popover } from "@domicile-desktop/sdk-component-library/Popover";
import { SearchField } from "@domicile-desktop/sdk-component-library/SearchField";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { FiltersProps } from "./Filters";
import { Filters } from "./Filters";

type Props = FiltersProps & {
  onSearch: (text: string) => void;
  search: string;
};

/**
 * The search over the calendar and the sites. In a narrow window it is a row
 * over the list, and a button beside the search opens the other two.
 */
export const Sidebar = ({ onSearch, search, ...filters }: Props) => (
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
      </div>
    </div>
    <div className={filtersStyles}>
      <Filters {...filters} />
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
  overflowY: "auto",
  padding: 3,
});

const searchRowStyles = flex({ align: "center", gap: 2 });

const searchStyles = css({ flexGrow: 1, minInlineSize: 0 });

const openerStyles = css({
  [NARROW]: { display: "block" },
  display: "none",
});

const filtersStyles = css({ [NARROW]: { display: "none" } });

const popoverStyles = css({ inlineSize: 56 });
