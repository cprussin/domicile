import { NavItem } from "@domicile-desktop/sdk-component-library/NavItem";
import type { ReactNode } from "react";
import { flex } from "../styled-system/patterns";
import type { Carried } from "./drag";
import { DROPPING, takingIn } from "./drop-props";
import type { Place } from "./place";
import { samePlace } from "./place";
import type { PlaceItem } from "./place-items";

type Props = {
  /** Where the window is, but while it searches. */
  at: Place | undefined;
  children: ReactNode;
  items: readonly (readonly PlaceItem[])[];
  /** Puts files in a place. */
  onDrop: (place: Place, carried: Carried) => void;
  onPlace: (place: Place) => void;
};

/** The places to go, in groups, under `children`. */
export const Sidebar = ({ at, children, items, onDrop, onPlace }: Props) => (
  <nav aria-label="Places" className={sidebarStyles}>
    {children}
    {items.map((group) => (
      <ul className={groupStyles} key={group[0]?.label}>
        {group.map(({ icon: Icon, label, place }) => {
          const here = at !== undefined && samePlace(at, place);
          return (
            <li key={label}>
              <NavItem
                current={here}
                icon={<Icon size={16} weight={here ? "fill" : "regular"} />}
                onClick={() => {
                  onPlace(place);
                }}
                {...takingIn(place, onDrop)}
              >
                {label}
              </NavItem>
            </li>
          );
        })}
      </ul>
    ))}
  </nav>
);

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
