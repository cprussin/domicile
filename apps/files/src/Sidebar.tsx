import { NavItem } from "@domicile-desktop/sdk-component-library/NavItem";
import { flex } from "../styled-system/patterns";
import type { Carried } from "./drag";
import { DROPPING, takingIn } from "./drop-props";
import type { Place } from "./place";
import { samePlace } from "./place";
import type { PlaceItem } from "./place-items";

type Props = {
  at: Place;
  items: readonly (readonly PlaceItem[])[];
  /** Puts files in a place. */
  onDrop: (place: Place, carried: Carried) => void;
  onPlace: (place: Place) => void;
};

/** The places to go, in groups. */
export const Sidebar = ({ at, items, onDrop, onPlace }: Props) => (
  <nav aria-label="Places" className={sidebarStyles}>
    {items.map((group) => (
      <ul className={groupStyles} key={group[0]?.label}>
        {group.map(({ icon: Icon, label, place }) => {
          const here = samePlace(at, place);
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

const sidebarStyles = flex({
  blockSize: "100%",
  direction: "column",
  gap: 4,
  overflowY: "auto",
  padding: 3,
});

const groupStyles = flex({
  "& [data-dropping]": DROPPING["&[data-dropping]"],
  direction: "column",
  gap: 0.5,
  listStyle: "none",
  margin: 0,
  padding: 0,
});
