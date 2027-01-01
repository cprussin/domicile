import type { FrozenDesk } from "@domicile-desktop/sdk/portal";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import {
  useKnownDisplays,
  useScreenRegion,
} from "@domicile-desktop/sdk-component-library/DisplayProvider";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import type { KeyboardEvent as KeyPress, PointerEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { css } from "../styled-system/css";
import { panelFoot, panelRoom, panelShift, screenOf } from "./panel-place";
import type { Pair, Region } from "./region";
import { clamp, overlap, rectangle } from "./region";
import { SizeTag } from "./SizeTag";

/** A button that takes the region selected, and a key that presses it. */
export type RegionAction = {
  icon: ReactNode;
  label: string;
  pick: (region: Region) => void;
  shortcut?: ((event: KeyboardEvent) => boolean) | undefined;
};

type Props = {
  /** The buttons beside Back; the last is the main one. */
  actions: readonly RegionAction[];
  /** Back to the picker: the Back button, or Escape. */
  back: () => void;
  /**
   * The desk to draw under the selection, which stays on it; the live desk
   * shows without it.
   */
  frozen?: FrozenDesk | undefined;
  /**
   * Drawing on the area selected: `layer` fills it, and `tools` are in
   * the panel, above its buttons. A drag the layer takes draws rather than moves the area.
   */
  markup?:
    | { layer: (region: Region) => ReactNode; tools: ReactNode }
    | undefined;
  /**
   * Whether it is up. Turned off, it fades out, out of reach, then calls
   * `onOpenChangeComplete(false)`.
   */
  open: boolean;
  onOpenChangeComplete: (open: boolean) => void;
  /** The user's screen, where an area begun with the keyboard starts. */
  screen: string | undefined;
};

enum GrabKind {
  Corner,
  Inside,
}

const Grab = {
  /** A corner dragged, or a new area drawn, from the `anchor` that stays. */
  Corner: (anchor: Pair) => ({ anchor, kind: GrabKind.Corner as const }),
  /** The area dragged `from` a point inside it, as it was `before`. */
  Inside: (from: Pair, before: Region) => ({
    before,
    from,
    kind: GrabKind.Inside as const,
  }),
};

type Grab = ReturnType<(typeof Grab)[keyof typeof Grab]>;

/**
 * Covers the whole page, which spans the desk, and lets the user select a
 * rectangle on it. The rectangle stays, with a corner to drag at each corner,
 * and a panel at the bottom of its screen has the buttons that take it. Dragging inside moves it, and
 * dragging outside draws a new one. It stays on the desk. A click that drags
 * nothing selects nothing. It fades in and out.
 *
 * With the keyboard, an arrow key or Enter selects the middle of `screen`.
 * Then arrow keys move the area, with Ctrl size it, and Enter takes it.
 */
export const RegionPicker = ({
  actions,
  back,
  frozen,
  markup,
  onOpenChangeComplete,
  open,
  screen,
}: Props) => {
  const display = useScreenRegion(screen);
  const [selected, setSelected] = useState<Region | undefined>(undefined);
  const [grab, setGrab] = useState<Grab | undefined>(undefined);
  const desk = useRef<HTMLDivElement>(null);
  const displays = useKnownDisplays();
  const panelScreen =
    selected === undefined
      ? undefined
      : (screenOf(selected, displays) ?? {
          position: [0, 0],
          size: [window.innerWidth, window.innerHeight],
        });

  // Takes the keyboard, and takes it back from a browser window's page. Keys
  // sent to a focused page never reach this document, so Ctrl+C and Escape
  // would go to the page. Closing the picker's dialog returns focus to the
  // window under the desk, and the engine refocuses the last page when the
  // shell regains the keyboard. Focus elsewhere in the shell, such as the lock
  // screen's field, stays where it is.
  // Fading out, it lets the keyboard go.
  useEffect(() => {
    const root = desk.current;
    if (root === null) {
      throw new Error("region picker: no desk to focus");
    } else if (open) {
      const keep = (event: FocusEvent) => {
        if (
          event.target instanceof Element &&
          event.target.localName === "webview"
        ) {
          root.focus({ preventScroll: true });
        }
      };
      root.focus({ preventScroll: true });
      document.addEventListener("focusin", keep);
      return () => {
        document.removeEventListener("focusin", keep);
      };
    } else {
      return undefined;
    }
  }, [open]);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const pressed = actions.find(({ shortcut }) => shortcut?.(event));
      if (event.key === "Escape") {
        back();
      } else if (
        pressed !== undefined &&
        selected !== undefined &&
        // As the buttons, which are not there while it is dragged.
        grab === undefined
      ) {
        event.preventDefault();
        pressed.pick(selected);
      }
    };
    if (open) {
      document.addEventListener("keydown", press);
    }
    return () => {
      document.removeEventListener("keydown", press);
    };
  }, [actions, back, grab, open, selected]);

  /** A key pressed on the desk itself, rather than on a control over it. */
  const onDeskKey = (event: KeyPress) => {
    const by = ARROWS[event.key];
    // Not one still held from the button that opened the picker.
    const entered = event.key === "Enter" && !event.repeat;
    if (selected === undefined) {
      if (by !== undefined || entered) {
        event.preventDefault();
        const shown: Region = {
          position: [pixels(display?.left) ?? 0, pixels(display?.top) ?? 0],
          size: [
            pixels(display?.width) ?? window.innerWidth,
            pixels(display?.height) ?? window.innerHeight,
          ],
        };
        setSelected(
          middleOf(frozen === undefined ? shown : frozenPart(frozen, shown)),
        );
      }
    } else if (by !== undefined) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const far: Pair = [by[0] * step, by[1] * step];
      setSelected(
        event.ctrlKey
          ? sizedBy(selected, far, deskOf(frozen))
          : movedBy(selected, far, deskOf(frozen)),
      );
    } else if (entered && grab === undefined) {
      event.preventDefault();
      actions.at(-1)?.pick(selected);
    }
  };

  // On the page's body, after any dialog already up, such as the launcher,
  // so it draws over that dialog and takes the pointer from it.
  return createPortal(
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: an application takes the keyboard
    <div
      aria-description="Or press Enter to select the middle of the screen. Arrow keys move the area, with Ctrl they size it, and with Shift they go further. Enter takes it."
      aria-label="Drag to select an area"
      className={deskStyles}
      // A press on any screen is on the picker, so it goes to no other screen;
      // see the shell's `useOverlays`.
      data-covers-desk=""
      data-leaving={open ? undefined : ""}
      data-selected={selected === undefined ? undefined : ""}
      inert={!open}
      onKeyDown={(event) => {
        if (event.key === "Tab") {
          keepTab(event);
        } else if (event.target === event.currentTarget) {
          onDeskKey(event);
        }
      }}
      onPointerDown={(event) => {
        const point = pointAt(event);
        setGrab(Grab.Corner(point));
        setSelected(rectangle(point, point));
      }}
      onPointerMove={(event) => {
        if (grab !== undefined) {
          setSelected(dragged(grab, pointAt(event), deskOf(frozen)));
        }
      }}
      onPointerUp={(event) => {
        if (grab !== undefined) {
          const region = dragged(grab, pointAt(event), deskOf(frozen));
          setGrab(undefined);
          setSelected(
            region.size[0] > 0 && region.size[1] > 0 ? region : undefined,
          );
        }
      }}
      onTransitionEnd={(event) => {
        if (
          !open &&
          event.target === event.currentTarget &&
          event.propertyName === "opacity"
        ) {
          onOpenChangeComplete(false);
        }
      }}
      ref={desk}
      role="application"
      // Focusable, so it can hold the keyboard.
      tabIndex={-1}
    >
      {frozen !== undefined && (
        <img
          alt="The desk"
          className={frozenStyles}
          draggable={false}
          src={frozen.frame}
          style={{
            height: `${String(frozen.desk.size[1])}px`,
            left: `${String(frozen.desk.position[0])}px`,
            // The shell's reset holds pictures to the page's width, which
            // narrows when a monitor goes.
            maxWidth: "none",
            top: `${String(frozen.desk.position[1])}px`,
            width: `${String(frozen.desk.size[0])}px`,
          }}
        />
      )}
      {selected !== undefined && (
        <div
          aria-label="Selected area"
          className={selectedStyles}
          data-grabbing={grab === undefined ? undefined : ""}
          onPointerDown={(event) => {
            event.stopPropagation();
            setGrab(Grab.Inside(pointAt(event), selected));
          }}
          role="group"
          style={{
            height: `${String(selected.size[1])}px`,
            left: `${String(selected.position[0])}px`,
            top: `${String(selected.position[1])}px`,
            width: `${String(selected.size[0])}px`,
          }}
        >
          {markup !== undefined &&
            selected.size[0] > 0 &&
            selected.size[1] > 0 &&
            markup.layer(selected)}
          <SizeTag height={selected.size[1]} width={selected.size[0]} />
          {CORNERS.map((corner) => (
            <span
              className={cornerStyles}
              data-corner={corner}
              key={corner}
              onPointerDown={(event) => {
                event.stopPropagation();
                setGrab(Grab.Corner(opposite(selected, corner)));
              }}
            />
          ))}
        </div>
      )}
      {selected !== undefined && panelScreen !== undefined && (
        <AreaPanel
          actions={actions}
          area={selected}
          back={back}
          hidden={grab !== undefined}
          // Back at the bottom once it goes to another screen.
          key={panelScreen.position.join()}
          screen={panelScreen}
          tools={markup?.tools}
        />
      )}
      <p className={hintStyles}>
        Drag, or press Enter, to select an area. Escape goes back.
      </p>
      <p className={saidStyles} role="status">
        {selected !== undefined && grab === undefined && describe(selected)}
      </p>
    </div>,
    document.body,
  );
};

/**
 * What can be done with `area`: `tools`, over Back and `actions`. At the bottom
 * of `screen`, wherever the area is, until it is dragged by its edges. Faded out
 * and out of reach while `hidden`.
 */
const AreaPanel = ({
  actions,
  area,
  back,
  hidden,
  screen,
  tools,
}: {
  actions: readonly RegionAction[];
  area: Region;
  back: () => void;
  hidden: boolean;
  screen: Region;
  tools: ReactNode;
}) => {
  const [shift, setShift] = useState<Pair>([0, 0]);
  // Where the pointer would be with no shift.
  const [held, setHeld] = useState<Pair | undefined>(undefined);
  const foot = panelFoot(screen);
  return (
    <div
      aria-label="Selected area"
      className={panelStyles}
      data-held={held === undefined ? undefined : ""}
      data-hidden={hidden ? "" : undefined}
      inert={hidden}
      onPointerCancel={() => {
        setHeld(undefined);
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (isPanelItself(event)) {
          event.currentTarget.setPointerCapture(event.pointerId);
          const point = pointAt(event);
          setHeld([point[0] - shift[0], point[1] - shift[1]]);
        }
      }}
      onPointerMove={(event) => {
        if (held !== undefined) {
          const point = pointAt(event);
          const { offsetHeight, offsetWidth } = event.currentTarget;
          setShift(
            panelShift(
              [point[0] - held[0], point[1] - held[1]],
              [offsetWidth, offsetHeight],
              screen,
            ),
          );
        }
      }}
      onPointerUp={() => {
        setHeld(undefined);
      }}
      role="toolbar"
      style={{
        left: `${String(foot[0] + shift[0])}px`,
        maxWidth: `${String(panelRoom(screen))}px`,
        top: `${String(foot[1] + shift[1])}px`,
      }}
    >
      {tools}
      <div className={panelRowStyles}>
        <Button
          beforeIcon={<ArrowLeftIcon />}
          onClick={back}
          size="sm"
          variant="ghost"
        >
          Back
        </Button>
        <div className={actionsStyles}>
          {actions.map(({ icon, label, pick }, index) => (
            <Button
              beforeIcon={icon}
              key={label}
              onClick={() => {
                pick(area);
              }}
              size="sm"
              variant={index === actions.length - 1 ? "accent" : "primary"}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
};

/** Whether `event` is on the panel, not on a control or on a popup of one. */
const isPanelItself = ({
  currentTarget,
  target,
}: PointerEvent<HTMLElement>): boolean =>
  target instanceof Element &&
  currentTarget.contains(target) &&
  target.closest("button") === null;

const CORNERS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const;

type Corner = (typeof CORNERS)[number];

/**
 * Turns Tab back at either end of the picker, which covers the page: the
 * controls under it stay out of reach.
 */
const keepTab = (event: KeyPress<HTMLElement>) => {
  const desk = event.currentTarget;
  const controls = [
    ...desk.querySelectorAll<HTMLElement>("button, input, textarea"),
  ].filter((control) => control.tabIndex >= 0 && !control.matches(":disabled"));
  const last = controls.at(-1) ?? desk;
  if (event.shiftKey && event.target === desk) {
    event.preventDefault();
    last.focus();
  } else if (event.target === (event.shiftKey ? (controls[0] ?? desk) : last)) {
    event.preventDefault();
    desk.focus({ preventScroll: true });
  }
};

const ARROWS: Readonly<Record<string, Pair>> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
};

/** The middle half, each way, of `whole`. */
const middleOf = ({ position, size }: Region): Region => ({
  position: [
    Math.round(position[0] + size[0] / 4),
    Math.round(position[1] + size[1] / 4),
  ],
  size: [Math.round(size[0] / 2), Math.round(size[1] / 2)],
});

/** The desk in whole page pixels: `frozen`, or else the page, which spans it. */
const deskOf = (frozen: FrozenDesk | undefined): Region => {
  if (frozen === undefined) {
    return { position: [0, 0], size: [window.innerWidth, window.innerHeight] };
  } else {
    const [left, top] = frozen.desk.position;
    const [width, height] = frozen.desk.size;
    return rectangle(
      [Math.ceil(left), Math.ceil(top)],
      [Math.floor(left + width), Math.floor(top + height)],
    );
  }
};

/**
 * What `frozen` has of `screen`: all of it when it has none, as of a screen
 * that joined since.
 */
const frozenPart = (frozen: FrozenDesk, screen: Region): Region => {
  const desk = deskOf(frozen);
  return overlap(desk, screen) ?? desk;
};

/** `region` moved, and kept on `desk`. */
const movedBy = (
  { position, size }: Region,
  by: Pair,
  desk: Region,
): Region => ({
  position: [
    clamp(
      position[0] + by[0],
      desk.position[0],
      desk.position[0] + desk.size[0] - size[0],
    ),
    clamp(
      position[1] + by[1],
      desk.position[1],
      desk.position[1] + desk.size[1] - size[1],
    ),
  ],
  size,
});

/** `region` with its bottom right corner moved, and kept on `desk`. */
const sizedBy = (
  { position, size }: Region,
  by: Pair,
  desk: Region,
): Region => ({
  position,
  size: [
    clamp(size[0] + by[0], 1, desk.position[0] + desk.size[0] - position[0]),
    clamp(size[1] + by[1], 1, desk.position[1] + desk.size[1] - position[1]),
  ],
});

/** `point`, or the nearest to it on `desk`. */
const nearest = (point: Pair, { position, size }: Region): Pair => [
  clamp(point[0], position[0], position[0] + size[0]),
  clamp(point[1], position[1], position[1] + size[1]),
];

/** A display's place, which comes as CSS lengths in pixels. */
const pixels = (length: string | number | undefined): number | undefined =>
  length === undefined ? undefined : Number.parseFloat(String(length));

const describe = ({ position, size }: Region): string =>
  `${String(size[0])} by ${String(size[1])} selected, ${String(position[0])} from the left, ${String(position[1])} from the top`;

const saidStyles = css({ srOnly: true });

const deskStyles = css({
  _starting: { opacity: 0 },
  "&[data-leaving]": {
    opacity: 0,
    transition: "opacity {durations.fast} {easings.in}",
  },
  "&[data-selected]": { backgroundColor: "transparent" },
  backgroundColor: "backdrop",
  cursor: "crosshair",
  inset: 0,
  opacity: 1,
  overflow: "hidden",
  position: "fixed",
  touchAction: "none",
  transition: "opacity {durations.normal} {easings.out}",
  userSelect: "none",
  zIndex: "modal",
});

// Placed by the desk's own position on the page, which is physical.
const frozenStyles = css({ pointerEvents: "none", position: "absolute" });

const hintStyles = css({
  backgroundColor: "card",
  borderRadius: "full",
  color: "foreground",
  fontSize: "sm",
  insetBlockStart: 4,
  insetInline: 0,
  margin: 0,
  marginInline: "auto",
  paddingBlock: 1,
  paddingInline: 4,
  pointerEvents: "none",
  position: "absolute",
  width: "fit-content",
});

// Its edge is a shadow, not a border, so what is drawn on it fills all of the
// area. Shades the rest of the page, as the picker's preview shades the rest
// of the desk.
const selectedStyles = css({
  boxShadow:
    "inset 0 0 0 {spacing.0.5} {colors.accent}, 0 0 0 100vmax {colors.backdrop}",
  cursor: "move",
  position: "absolute",
});

// Small while the area is drawn or dragged, then snapping out on a spring
// when it is let go.
const cornerStyles = css({
  "[data-grabbing] > &": { transform: "scale(0.5)" },
  "&[data-corner=bottom-left]": {
    cursor: "nesw-resize",
    insetBlockEnd: -1,
    insetInlineStart: -1,
  },
  "&[data-corner=bottom-right]": {
    cursor: "nwse-resize",
    insetBlockEnd: -1,
    insetInlineEnd: -1,
  },
  "&[data-corner=top-left]": {
    cursor: "nwse-resize",
    insetBlockStart: -1,
    insetInlineStart: -1,
  },
  "&[data-corner=top-right]": {
    cursor: "nesw-resize",
    insetBlockStart: -1,
    insetInlineEnd: -1,
  },
  backgroundColor: "accent",
  blockSize: 3,
  border: "{spacing.0.5} solid {colors.background}",
  borderRadius: "xs",
  inlineSize: 3,
  position: "absolute",
  transform: "scale(1)",
  transition: "transform {durations.springs.bouncy} {easings.springs.bouncy}",
});

// Springs in when the area is let go.
const panelStyles = css({
  "&[data-held]": { cursor: "grabbing" },
  "&[data-hidden]": { opacity: 0, transform: "scale(0.95)" },
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "2xl",
  boxShadow: "{shadows.lifted}",
  cursor: "grab",
  display: "flex",
  flexDirection: "column",
  gap: 3,
  // Its own width, not what is left right of its place.
  inlineSize: "max-content",
  minInlineSize: 72,
  opacity: 1,
  padding: 3,
  position: "absolute",
  transform: "scale(1)",
  transition:
    "opacity {durations.normal} {easings.out}, transform {durations.springs.snappy} {easings.springs.snappy}",
  // Its place is the middle of its foot.
  translate: "-50% -100%",
  whiteSpace: "nowrap",
});

const panelRowStyles = css({
  alignItems: "center",
  display: "flex",
  justifyContent: "space-between",
});

const actionsStyles = css({
  display: "grid",
  gap: 2,
  gridAutoColumns: "minmax({spacing.28}, 1fr)",
  gridAutoFlow: "column",
});

/** Where `event` is on the page, in whole pixels. */
const pointAt = (event: PointerEvent): Pair => [
  Math.round(event.clientX),
  Math.round(event.clientY),
];

/** The area `grab` gives with the pointer at `point`, kept on `desk`. */
const dragged = (grab: Grab, point: Pair, desk: Region): Region => {
  switch (grab.kind) {
    case GrabKind.Corner:
      return rectangle(nearest(grab.anchor, desk), nearest(point, desk));
    case GrabKind.Inside:
      return movedBy(
        grab.before,
        [point[0] - grab.from[0], point[1] - grab.from[1]],
        desk,
      );
  }
};

/** The corner of `region` across from `corner`, which stays as it is dragged. */
const opposite = (region: Region, corner: Corner): Pair => {
  const [left, top] = region.position;
  const right = left + region.size[0];
  const bottom = top + region.size[1];
  switch (corner) {
    case "top-left":
      return [right, bottom];
    case "top-right":
      return [left, bottom];
    case "bottom-left":
      return [right, top];
    case "bottom-right":
      return [left, top];
  }
};
