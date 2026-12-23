import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";

import { css } from "../styled-system/css";
import { crumbsOf, Place, PlaceKind } from "./place";

type Props = {
  at: Place;
  home: string;
  onPlace: (place: Place) => void;
};

/** The folders down to the one shown, each of which can be gone to. */
export const Crumbs = ({ at, home, onPlace }: Props) => (
  <nav aria-label="Path" className={crumbsStyles}>
    {stopsOf(at, home).map(({ name, place }, index, all) => (
      <span className={crumbStyles} key={`${index} ${name}`}>
        {index > 0 && <CaretRightIcon aria-hidden size={12} />}
        <button
          aria-current={index === all.length - 1 ? "location" : undefined}
          className={buttonStyles}
          onClick={() => {
            onPlace(place);
          }}
          type="button"
        >
          {name}
        </button>
      </span>
    ))}
  </nav>
);

const stopsOf = (
  at: Place,
  home: string,
): readonly { name: string; place: Place }[] => {
  switch (at.kind) {
    case PlaceKind.Folder: {
      return crumbsOf(at.path, home).map(({ name, path }) => ({
        name,
        place: Place.Folder(path),
      }));
    }
    case PlaceKind.Recent: {
      return [{ name: "Recent", place: at }];
    }
    case PlaceKind.Trash: {
      return [{ name: "Trash", place: at }];
    }
  }
};

/** As `App`'s: too narrow for more than the folder shown. */
const NARROW = "@container (max-width: 42rem)";

const crumbsStyles = css({
  alignItems: "center",
  display: "flex",
  flexGrow: 1,
  fontSize: "md",
  minInlineSize: 0,
});

// The folder shown is the last to be cut short.
const crumbStyles = css({
  "& svg": { color: "muted", flexShrink: 0 },
  "&:last-child svg": { [NARROW]: { display: "none" } },
  "&:not(:last-child)": {
    [NARROW]: { display: "none" },
    color: "muted",
    flexShrink: 2,
  },
  alignItems: "center",
  display: "flex",
  minInlineSize: 0,
});

const buttonStyles = css({
  _focusVisible: {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -0.5,
  },
  "&[aria-current]": { fontWeight: "semibold" },
  backgroundColor: { _hover: "fillSubtle", base: "transparent" },
  blockSize: 7,
  borderRadius: "md",
  borderStyle: "none",
  color: "inherit",
  cursor: "pointer",
  font: "inherit",
  minInlineSize: 0,
  overflow: "hidden",
  paddingInline: 1.5,
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
