import { NavItem } from "@domicile-desktop/sdk-component-library/NavItem";
import { flex } from "../styled-system/patterns";
import type { Place } from "./place";
import { samePlace } from "./place";
import type { PlaceItem } from "./place-items";

type Props = {
  at: Place;
  items: readonly (readonly PlaceItem[])[];
  onPlace: (place: Place) => void;
};

/** The places to go, in groups. */
export const Sidebar = ({ at, items, onPlace }: Props) => (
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
  direction: "column",
  gap: 0.5,
  listStyle: "none",
  margin: 0,
  padding: 0,
});
