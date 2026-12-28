import { Toggle } from "@base-ui/react/toggle";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { IconButton } from "@domicile-desktop/sdk-component-library/IconButton";
import { Menu } from "@domicile-desktop/sdk-component-library/Menu";
import { ToggleGroup } from "@domicile-desktop/sdk-component-library/ToggleGroup";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { SidebarSimpleIcon } from "@phosphor-icons/react/dist/ssr/SidebarSimple";
import { SortAscendingIcon } from "@phosphor-icons/react/dist/ssr/SortAscending";

import { css } from "../styled-system/css";
import { hstack } from "../styled-system/patterns";
import { Crumbs } from "./Crumbs";
import type { Dropped } from "./drop-props";
import { Sort } from "./entry";
import type { Crumb, Place } from "./place";
import type { PlaceItem } from "./place-items";
import { keyOf } from "./place-items";
import type { Look } from "./store";
import { View } from "./store";

const SORTS = [
  { label: "Name", sort: Sort.Name },
  { label: "Newest", sort: Sort.Newest },
  { label: "Largest", sort: Sort.Largest },
  { label: "Kind", sort: Sort.Kind },
] as const;

const VIEWS = [
  { label: "Grid", value: View.Grid },
  { label: "List", value: View.List },
];

type Props = {
  at: Place;
  roots: readonly Crumb[];
  items: readonly (readonly PlaceItem[])[];
  look: Look;
  onDrop: (place: Place, dropped: Dropped) => void;
  /** Empties the trash, when it shows and holds something. */
  onEmpty: (() => void) | undefined;
  onLook: (look: Look) => void;
  /** Makes a folder in the one shown, if one is. */
  onNewFolder: (() => void) | undefined;
  onItem: (item: PlaceItem) => void;
  onPlace: (place: Place) => void;
  onStep: (by: -1 | 1) => void;
  /** What to show in place of where the window is, such as "3 results". */
  title: string | undefined;
  /** Whether the user picks between grid and list. */
  viewed: boolean;
  /** Which ways Back and Forward go. */
  steps: { back: boolean; forward: boolean };
};

/** Where the window is, and how it shows files. */
export const Header = ({
  at,
  roots,
  items,
  look,
  onDrop,
  onEmpty,
  onItem,
  onLook,
  onNewFolder,
  onPlace,
  onStep,
  steps,
  title,
  viewed,
}: Props) => (
  <header className={headerStyles}>
    <span className={stepStyles}>
      <IconButton
        disabled={!steps.back}
        label="Back"
        onClick={() => {
          onStep(-1);
        }}
      >
        <ArrowLeftIcon size={14} />
      </IconButton>
      <IconButton
        disabled={!steps.forward}
        label="Forward"
        onClick={() => {
          onStep(1);
        }}
      >
        <ArrowRightIcon size={14} />
      </IconButton>
    </span>
    {title === undefined ? (
      <Crumbs at={at} onDrop={onDrop} onPlace={onPlace} roots={roots} />
    ) : (
      <strong className={titleStyles}>{title}</strong>
    )}
    {onEmpty !== undefined && (
      <Button onClick={onEmpty} size="sm" variant="dangerGhost">
        Empty trash
      </Button>
    )}
    {onNewFolder !== undefined && (
      <span className={newFolderStyles}>
        <Button onClick={onNewFolder} size="sm" variant="ghost">
          New folder
        </Button>
      </span>
    )}
    <span className={placesStyles}>
      <Menu
        trigger={
          <Button
            afterIcon={<CaretDownIcon size={12} />}
            size="sm"
            variant="outline"
          >
            Places
          </Button>
        }
      >
        {items.flat().map((item) => {
          const { icon: Icon, label } = item;
          return (
            <Menu.Item
              icon={<Icon />}
              key={keyOf(item)}
              onClick={() => {
                onItem(item);
              }}
            >
              {label}
            </Menu.Item>
          );
        })}
      </Menu>
    </span>
    <SortMenu look={look} onLook={onLook} />
    {viewed && (
      <ToggleGroup
        label="View"
        onValueChange={(view) => {
          if (view !== undefined) {
            onLook({ ...look, view });
          }
        }}
        options={VIEWS}
        value={look.view}
      />
    )}
    <span className={previewStyles}>
      <Toggle
        onPressedChange={(preview) => {
          onLook({ ...look, preview });
        }}
        pressed={look.preview}
        render={
          <Button label="Preview" size="sm" variant="ghost">
            <SidebarSimpleIcon mirrored size={16} />
          </Button>
        }
      />
    </span>
  </header>
);

const SortMenu = ({ look, onLook }: Pick<Props, "look" | "onLook">) => (
  <Menu
    trigger={
      <Button
        beforeIcon={<SortAscendingIcon size={14} />}
        label={`Sort by: ${labelOf(look.sort)}`}
        size="sm"
        variant="ghost"
      >
        {labelOf(look.sort)}
      </Button>
    }
  >
    <Menu.RadioGroup value={look.sort}>
      {SORTS.map(({ label, sort }) => (
        <Menu.RadioItem
          closeOnClick
          key={label}
          onClick={() => {
            onLook({ ...look, sort });
          }}
          value={sort}
        >
          {label}
        </Menu.RadioItem>
      ))}
    </Menu.RadioGroup>
    <Menu.Separator />
    <Menu.CheckboxItem
      checked={look.hidden}
      closeOnClick
      onCheckedChange={(hidden) => {
        onLook({ ...look, hidden });
      }}
    >
      Hidden files
    </Menu.CheckboxItem>
  </Menu>
);

const labelOf = (sort: Sort): string =>
  SORTS.find((each) => each.sort === sort)?.label ?? "";

/** As `App`'s: too narrow for the sidebar. */
const NARROW = "@container app (max-width: 42rem)";

/** Too narrow for the folder's name beside the controls, as `Crumbs`'. */
const SLIM = "@container app (max-width: 30rem)";

const headerStyles = hstack({
  [NARROW]: { paddingInline: 3 },
  [SLIM]: { flexWrap: "wrap", paddingBlock: 2 },
  borderBlockEnd: "1px solid {colors.divider}",
  containerName: "header",
  containerType: "inline-size",
  flexShrink: 0,
  gap: 2,
  minBlockSize: 14,
  paddingInline: 4,
});

const stepStyles = css({ display: "flex", flexShrink: 0 });

/** As `App`'s: too narrow for the preview. */
const SNUG = "@container app (max-width: 60rem)";

const previewStyles = css({ [SNUG]: { display: "none" }, display: "flex" });

/** Too little room beside the folder's name. */
const TIGHT = "@container header (max-width: 36rem)";

const newFolderStyles = css({ [TIGHT]: { display: "none" }, flexShrink: 0 });

const titleStyles = css({
  [SLIM]: { flexBasis: "60%" },
  flexGrow: 1,
  fontWeight: "semibold",
  minInlineSize: 0,
  paddingInline: 1.5,
});

const placesStyles = css({ [NARROW]: { display: "block" }, display: "none" });
