import { Toggle } from "@base-ui/react/toggle";
import { Button } from "@domicile-desktop/sdk-component-library/Button";

import { css } from "../styled-system/css";
import { Filter } from "./search";

const FILTERS = [
  { filter: Filter.Pictures, label: "Pictures" },
  { filter: Filter.Documents, label: "Documents" },
  { filter: Filter.VideoAndAudio, label: "Video and audio" },
  { filter: Filter.ThisWeek, label: "This week" },
  { filter: Filter.Large, label: "Over 10 MB" },
] as const;

type Props = {
  filter: Filter | undefined;
  onFilter: (filter: Filter | undefined) => void;
};

/** What narrows a search, one at a time. */
export const Filters = ({ filter, onFilter }: Props) => (
  <fieldset aria-label="Filters" className={filtersStyles}>
    {FILTERS.map((each) => (
      <Toggle
        key={each.label}
        onPressedChange={(pressed) => {
          onFilter(pressed ? each.filter : undefined);
        }}
        pressed={each.filter === filter}
        render={
          <Button rounded size="sm" variant="outline">
            {each.label}
          </Button>
        }
      />
    ))}
  </fieldset>
);

const filtersStyles = css({
  borderStyle: "none",
  display: "flex",
  flexShrink: 0,
  flexWrap: "wrap",
  gap: 1.5,
  margin: 0,
  minInlineSize: 0,
  padding: 0,
  paddingBlockStart: 4,
  paddingInline: 4,
});
