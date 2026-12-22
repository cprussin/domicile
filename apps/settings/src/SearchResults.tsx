import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";

import { css } from "../styled-system/css";
import { OpenRow } from "./OpenRow";
import { Page } from "./Page";
import { PageIcon } from "./PageIcon";
import type { PageId } from "./pages";
import { PAGES } from "./pages";
import { found } from "./search";
import type { ShellOption } from "./shell-options";

type Props = {
  query: string;
  /** The options the shell declares. */
  options: readonly ShellOption[];
  /** Opens a page, at the setting titled `setting` if it is given. */
  onOpen: (page: PageId, setting?: string) => void;
};

/** The pages and settings that match a search, each opening its page. */
export const SearchResults = ({ onOpen, options, query }: Props) => {
  const { pages, settings } = found(query, options);
  return (
    <Page title="Search">
      {pages.length + settings.length === 0 ? (
        <p className={noneStyles}>No setting matches “{query}”.</p>
      ) : (
        <RowGroup>
          {pages.map((page) => (
            <OpenRow
              icon={<PageIcon page={page} />}
              key={page}
              onOpen={() => {
                onOpen(page);
              }}
              title={PAGES[page].title}
            />
          ))}
          {settings.map(({ page, title }) => (
            <OpenRow
              detail={PAGES[page].title}
              icon={<PageIcon page={page} />}
              key={`${page}-${title}`}
              onOpen={() => {
                onOpen(page, title);
              }}
              title={title}
            />
          ))}
        </RowGroup>
      )}
    </Page>
  );
};

const noneStyles = css({ color: "muted", fontSize: "sm", margin: 0 });
