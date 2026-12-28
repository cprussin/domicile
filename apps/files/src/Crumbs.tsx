import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";

import { css } from "../styled-system/css";
import type { Dropped } from "./drop-props";
import { DROPPING, takingIn } from "./drop-props";
import type { Crumb } from "./place";
import { crumbsOf, Place, PlaceKind } from "./place";

type Props = {
  at: Place;
  roots: readonly Crumb[];
  /** Puts files in a place. */
  onDrop: (place: Place, dropped: Dropped) => void;
  onPlace: (place: Place) => void;
};

/** The folders down to the one shown, each of which can be gone to. */
export const Crumbs = ({ at, roots, onDrop, onPlace }: Props) => (
  <nav aria-label="Path" className={crumbsStyles}>
    {stopsOf(at, roots).map(({ name, place }, index, all) => (
      <span className={crumbStyles} key={`${index} ${name}`}>
        {index > 0 && <CaretRightIcon aria-hidden size={12} />}
        <button
          aria-current={index === all.length - 1 ? "location" : undefined}
          className={buttonStyles}
          onClick={() => {
            onPlace(place);
          }}
          type="button"
          {...takingIn(place, onDrop)}
        >
          {name}
        </button>
      </span>
    ))}
  </nav>
);

const stopsOf = (
  at: Place,
  roots: readonly Crumb[],
): readonly { name: string; place: Place }[] => {
  switch (at.kind) {
    case PlaceKind.Folder: {
      return crumbsOf(at.path, roots).map(({ name, path }) => ({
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

/** As `Header`'s: room for no more than the folder shown. */
const TIGHT = "@container header (max-width: 36rem)";

/** As `Header`'s: a line for the back and forward buttons and the path. */
const SLIM = "@container app (max-width: 30rem)";

const crumbsStyles = css({
  [SLIM]: { flexBasis: "60%" },
  alignItems: "center",
  display: "flex",
  flexGrow: 1,
  fontSize: "md",
  minInlineSize: 0,
});

// The folder shown is the last to be cut short.
const crumbStyles = css({
  "& svg": { color: "muted", flexShrink: 0 },
  "&:last-child svg": { [TIGHT]: { display: "none" } },
  "&:not(:last-child)": {
    [TIGHT]: { display: "none" },
    color: "muted",
    flexShrink: 2,
  },
  alignItems: "center",
  display: "flex",
  minInlineSize: 0,
});

const buttonStyles = css({
  ...DROPPING,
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
