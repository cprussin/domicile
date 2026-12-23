import { NavItem } from "@domicile-desktop/sdk-component-library/NavItem";
import type { ReactNode } from "react";
import { flex } from "../styled-system/patterns";
import { DriveItem } from "./DriveItem";
import type { Drive } from "./drives";
import type { Dropped } from "./drop-props";
import { DROPPING, takingIn } from "./drop-props";
import type { Place } from "./place";
import { samePlace } from "./place";
import type { PlaceItem } from "./place-items";
import type { Room } from "./useDrives";

type Props = {
  /** Where the window is, but while it searches. */
  at: Place | undefined;
  children: ReactNode;
  items: readonly (readonly PlaceItem[])[];
  /** Puts files in a place. */
  onDrop: (place: Place, carried: Dropped) => void;
  onEject: (drive: Drive) => void;
  onItem: (item: PlaceItem) => void;
  room: Room;
};

/** The places to go, in groups, under `children`. */
export const Sidebar = ({
  at,
  children,
  items,
  onDrop,
  onEject,
  onItem,
  room,
}: Props) => (
  <nav aria-label="Places" className={sidebarStyles}>
    {children}
    {items.map((group) => (
      <ul className={groupStyles} key={group[0]?.label}>
        {group.map((item) => {
          const button = (
            <PlaceButton at={at} item={item} onDrop={onDrop} onItem={onItem} />
          );
          const { drive, label } = item;
          return (
            <li key={drive?.id ?? label}>
              {drive === undefined ? (
                button
              ) : (
                <DriveItem
                  drive={drive}
                  onEject={onEject}
                  space={
                    drive.path === undefined ? undefined : room.get(drive.path)
                  }
                >
                  {button}
                </DriveItem>
              )}
            </li>
          );
        })}
      </ul>
    ))}
  </nav>
);

const PlaceButton = ({
  at,
  item,
  onDrop,
  onItem,
}: Pick<Props, "at" | "onDrop" | "onItem"> & { item: PlaceItem }) => {
  const { icon: Icon, label, place } = item;
  const here = at !== undefined && place !== undefined && samePlace(at, place);
  return (
    <NavItem
      current={here}
      icon={<Icon size={16} weight={here ? "fill" : "regular"} />}
      onClick={() => {
        onItem(item);
      }}
      {...(place === undefined ? {} : takingIn(place, onDrop))}
    >
      {label}
    </NavItem>
  );
};

/** As `App`'s: too narrow for the places. */
const NARROW = "@container (max-width: 42rem)";

const sidebarStyles = flex({
  blockSize: "100%",
  direction: "column",
  gap: 4,
  overflowY: "auto",
  padding: 3,
});

const groupStyles = flex({
  "& [data-dropping]": DROPPING["&[data-dropping]"],
  [NARROW]: { display: "none" },
  direction: "column",
  gap: 0.5,
  listStyle: "none",
  margin: 0,
  padding: 0,
});
