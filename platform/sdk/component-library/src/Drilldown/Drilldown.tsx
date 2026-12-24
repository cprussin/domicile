import type { KeyboardEvent, ReactNode } from "react";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { css, cva } from "../../styled-system/css";
import { Panel } from "../Panel/Panel";
import "../stylesheet";

/** The detail view: a title and its content. */
export type DrilldownDetail = {
  title: string;
  content: ReactNode;
};

type Props = {
  /** The main view, shown while there is no detail. */
  children: ReactNode;
} & (
  | {
      /** The detail to show over the main view, or `undefined` for none. */
      detail: DrilldownDetail | undefined;
      /** Called for the back button and Escape; the caller drops the detail. */
      onBack: () => void;
    }
  | { detail?: undefined; onBack?: undefined }
);

/**
 * Where a {@link DrilldownPage} draws, and how it says it is open: with what
 * leaves it, or `undefined` as it goes.
 */
type PageSlot = {
  pane: HTMLElement | null;
  setOnBack: (onBack: (() => void) | undefined) => void;
};

const PageSlot = createContext<PageSlot | undefined>(undefined);

/**
 * A main view with a detail view that slides in over it, as a `Panel` with
 * a back button. The detail puts controls in its header with `PanelAction`.
 *
 * Use it where a second panel won't fit, e.g. inside a popover that a
 * `Select` popup would close. The hidden view is `inert`, `aria-hidden` and
 * out of the flow. The last detail stays rendered so it can slide out. Drawn
 * in `currentcolor`. Focus in the view that leaves moves to the back button,
 * and back to what opened the detail. Escape goes back too, and does nothing
 * else, such as close a popover around it.
 *
 * Either view can open a {@link DrilldownPage}, one level deeper, which
 * slides in over both.
 */
export const Drilldown = ({ children, detail, onBack }: Props) => {
  const [shown, setShown] = useState(detail);
  if (detail !== undefined && detail !== shown) {
    setShown(detail);
  }
  const [pagePane, setPagePane] = useState<HTMLElement | null>(null);
  const [paged, setPaged] = useState(false);
  const pageBack = useRef<(() => void) | undefined>(undefined);
  const slot = useMemo(
    () => ({
      pane: pagePane,
      setOnBack: (back: (() => void) | undefined) => {
        pageBack.current = back;
        setPaged(back !== undefined);
      },
    }),
    [pagePane],
  );
  const open = detail !== undefined;
  const mainPane = useRef<HTMLDivElement>(null);
  const detailPane = useRef<HTMLDivElement>(null);
  useFocusFollows(
    (level) => [mainPane.current, detailPane.current, pagePane][level],
    levelOf(open, paged),
  );
  const goBackOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    const back = pageBack.current ?? (open ? onBack : undefined);
    if (back !== undefined && isOwnEscape(event)) {
      event.stopPropagation();
      back();
    }
  };
  return (
    <PageSlot.Provider value={slot}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: hears Escape from the views' controls, and Back is a button */}
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: the same handler, and the same reason */}
      <div className={rootStyles} onKeyDown={goBackOnEscape}>
        <div
          aria-hidden={open || paged}
          className={paneStyles({ place: open || paged ? "before" : "here" })}
          inert={open || paged}
          ref={mainPane}
        >
          {children}
        </div>
        <div
          aria-hidden={!open || paged}
          className={paneStyles({ place: placeOf(open, paged) })}
          inert={!open || paged}
          ref={detailPane}
        >
          {shown !== undefined && (
            <Panel onBack={onBack} title={shown.title}>
              {shown.content}
            </Panel>
          )}
        </div>
        <div
          aria-hidden={!paged}
          className={paneStyles({ place: paged ? "here" : "after" })}
          inert={!paged}
          ref={setPagePane}
        />
      </div>
    </PageSlot.Provider>
  );
};

type PageProps = {
  children: ReactNode;
  /** Called for the back button and Escape; the caller drops the page. */
  onBack: () => void;
  title: string;
};

/**
 * A page one level deeper than the view that renders it, such as an app's
 * settings from a list of apps. It is open while rendered. Its content stays
 * in the caller's tree, so it reads the caller's state as it changes.
 */
export const DrilldownPage = ({ children, onBack, title }: PageProps) => {
  const slot = useContext(PageSlot);
  if (slot === undefined) {
    throw new Error("DrilldownPage must be used within a <Drilldown>");
  } else {
    return (
      <Page onBack={onBack} slot={slot} title={title}>
        {children}
      </Page>
    );
  }
};

// Clips the pane sliding aside, but not the focus rings at its edges.
const rootStyles = css({
  overflow: "clip",
  overflowClipMargin: "{spacing.1}",
  position: "relative",
});

// The hidden pane overlays the shown one, slid aside. `visibility` changes
// after the slide ends.
const paneStyles = cva({
  base: {
    // `translateX` is physical: a transform takes no logical direction.
    _rtl: { "--forward": "-1" },
    "--forward": "1",
    transition:
      "transform {durations.normal} {easings.out}, visibility {durations.normal}",
  },
  variants: {
    place: {
      after: {
        insetBlockStart: 0,
        insetInline: 0,
        position: "absolute",
        transform: "translateX(calc(var(--forward) * 100%))",
        visibility: "hidden",
      },
      before: {
        insetBlockStart: 0,
        insetInline: 0,
        position: "absolute",
        transform: "translateX(calc(var(--forward) * -100%))",
        visibility: "hidden",
      },
      here: {
        position: "relative",
        transform: "translateX(0)",
        // Not `visibility`, which would hold hidden for the slide's first
        // frame, when `useFocusFollows` focuses the pane.
        transition: "transform {durations.normal} {easings.out}",
        visibility: "visible",
      },
    },
  },
});

/** A page in its pane, which slides in while the page is rendered. */
const Page = ({
  children,
  onBack,
  slot,
  title,
}: PageProps & { slot: PageSlot }) => {
  const { pane, setOnBack } = slot;
  useEffect(() => {
    setOnBack(onBack);
    return () => {
      setOnBack(undefined);
    };
  }, [onBack, setOnBack]);
  return (
    pane !== null &&
    createPortal(
      <Panel onBack={onBack} title={title}>
        {children}
      </Panel>,
      pane,
    )
  );
};

/**
 * An Escape pressed in the views that nothing there used: not one that ends a
 * composition, or closes a popup drawn elsewhere on the page.
 */
const isOwnEscape = (event: KeyboardEvent<HTMLDivElement>): boolean =>
  event.key === "Escape" &&
  !event.defaultPrevented &&
  !event.nativeEvent.isComposing &&
  event.target instanceof Node &&
  event.currentTarget.contains(event.target);

/** The view shown: 0 for the main one, 1 for the detail and 2 for a page. */
const levelOf = (open: boolean, paged: boolean): number => {
  if (paged) {
    return 2;
  } else {
    return open ? 1 : 0;
  }
};

/**
 * Moves focus with the view shown, since the one that leaves goes inert and
 * would drop it: in to the back button, and back out to what was focused
 * before. Focus elsewhere on the page stays where it is.
 */
const useFocusFollows = (
  paneAt: (level: number) => HTMLElement | null | undefined,
  level: number,
) => {
  const shown = useRef({ level });
  // What was focused in each view as a deeper one covered it.
  const openers = useRef(new Map<number, HTMLElement | undefined>());
  useLayoutEffect(() => {
    const from = shown.current.level;
    shown.current = { level };
    const focused = document.activeElement;
    const inside =
      focused instanceof HTMLElement && paneAt(from)?.contains(focused) === true
        ? focused
        : undefined;
    if (level > from) {
      openers.current.set(from, inside);
      if (inside !== undefined) {
        focusFirst(paneAt(level));
      }
    } else if (level < from) {
      const opener = openers.current.get(level);
      // A page is taken out with its focused button, leaving the body focused.
      if (
        opener !== undefined &&
        (inside !== undefined || focused === document.body)
      ) {
        if (opener.isConnected) {
          opener.focus(IN_PLACE);
        } else {
          focusFirst(paneAt(level));
        }
      }
    }
  });
};

/** Focuses the first button in `pane`, a detail's or page's being Back. */
const focusFirst = (pane: HTMLElement | null | undefined) => {
  pane?.querySelector("button")?.focus(IN_PLACE);
};

/** The view is still sliding in, and scrolling to it would cut that short. */
const IN_PLACE: FocusOptions = { preventScroll: true };

/** Where the detail sits: in view, slid aside for a page, or waiting. */
const placeOf = (open: boolean, paged: boolean) => {
  if (paged) {
    return "before";
  } else {
    return open ? "here" : "after";
  }
};
