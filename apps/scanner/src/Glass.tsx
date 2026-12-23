import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { usePictureUrl } from "@domicile-desktop/sdk-component-library/usePictureUrl";
import { ScanIcon } from "@phosphor-icons/react/dist/ssr/Scan";
import type { KeyboardEvent, PointerEvent } from "react";
import { useRef, useState } from "react";
import { css } from "../styled-system/css";
import { center } from "../styled-system/patterns";
import { arrowMove } from "./arrow-keys";
import type { Box, Grip, Point } from "./boxes";
import { cornersOf, drawnBox, movedBox, resizedBox } from "./boxes";
import type { Region, Size } from "./driver";
import type { PageFiles } from "./page-files";
import { SpotPicker } from "./SpotPicker";
import type { Preview } from "./scan-job";
import type { BoxPicture } from "./usePreviewPictures";

type Props = {
  boxes: readonly Box[];
  files: PageFiles;
  glass: Size;
  onDraw: (boxes: Box[]) => void;
  /** Hears the point clicked, in millimeters, in place of a drag. */
  onPick: ((point: Point) => void) | undefined;
  onSelect: (id: number) => void;
  pictures: ReadonlyMap<number, BoxPicture>;
  preview: Preview | undefined;
  /** How far the scanner's lamp is, in percent, while it scans. */
  lamp: number | undefined;
  selected: Box | undefined;
  zoom: number;
};

enum DragKind {
  Draw,
  Move,
  Resize,
}

const Drag = {
  Draw: (from: Point, id: number) => ({
    from,
    id,
    kind: DragKind.Draw as const,
  }),
  Move: (from: Point, box: Box) => ({
    box,
    from,
    kind: DragKind.Move as const,
  }),
  Resize: (from: Point, box: Box, grip: Grip) => ({
    box,
    from,
    grip,
    kind: DragKind.Resize as const,
  }),
};

type Drag = ReturnType<(typeof Drag)[keyof typeof Drag]>;

/**
 * The scanner's glass, with a box round each page or picture that will be
 * scanned. A drag on the glass draws a box; its middle moves it and its edges
 * size it. So do the arrow keys, alone and with Ctrl.
 */
export const Glass = ({
  boxes,
  files,
  glass,
  lamp,
  onDraw,
  onPick,
  onSelect,
  pictures,
  preview,
  selected,
  zoom,
}: Props) => {
  const bed = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>();
  const raw = usePictureUrl(files, preview?.page.path);

  const pointAt = (event: { clientX: number; clientY: number }): Point => {
    const bounds = bed.current?.getBoundingClientRect();
    return bounds === undefined
      ? { x: 0, y: 0 }
      : {
          x: ((event.clientX - bounds.left) / bounds.width) * glass.width,
          y: ((event.clientY - bounds.top) / bounds.height) * glass.height,
        };
  };

  const grab = (event: PointerEvent, next: Drag) => {
    event.stopPropagation();
    bed.current?.setPointerCapture(event.pointerId);
    setDrag(next);
  };

  const replace = (box: Box) => {
    onDraw(
      boxes.some(({ id }) => id === box.id)
        ? boxes.map((other) => (other.id === box.id ? box : other))
        : [...boxes, box],
    );
    onSelect(box.id);
  };

  const follow = (event: PointerEvent) => {
    if (drag !== undefined) {
      const point = pointAt(event);
      const box = draggedBox(drag, point, glass);
      if (box !== undefined) {
        replace(box);
      }
    }
  };

  const start = (event: PointerEvent) => {
    const point = pointAt(event);
    if (onPick === undefined) {
      const id = Math.max(0, ...boxes.map((box) => box.id)) + 1;
      grab(event, Drag.Draw(point, id));
    } else {
      onPick(point);
    }
  };

  const onKey = (event: KeyboardEvent, box: Box) => {
    const by = arrowMove(event);
    if (by !== undefined) {
      event.preventDefault();
      replace(
        event.ctrlKey
          ? resizedBox(box, FAR_CORNER, by, glass)
          : movedBox(box, by, glass),
      );
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onDraw(boxes.filter(({ id }) => id !== box.id));
    }
  };

  return (
    <div className={roomStyles}>
      <div
        className={bedStyles}
        data-picking={onPick === undefined ? undefined : ""}
        data-testid="glass"
        onPointerCancel={() => {
          setDrag(undefined);
        }}
        onPointerDown={start}
        onPointerMove={follow}
        onPointerUp={() => {
          setDrag(undefined);
        }}
        ref={bed}
        style={{
          aspectRatio: `${String(glass.width)} / ${String(glass.height)}`,
          inlineSize: `calc(min(100cqw, 100cqh * ${String(glass.width / glass.height)}) * ${String(zoom)})`,
        }}
      >
        {preview === undefined ? (
          <div className={emptyStyles}>
            <EmptyState
              hint="Put a page on the glass, then press Preview or Scan."
              icon={ScanIcon}
              title="Nothing previewed yet"
            />
          </div>
        ) : (
          raw !== undefined && (
            <img
              alt="The scanner's glass"
              className={rawStyles}
              draggable={false}
              src={raw}
              style={placeOf(preview.region, glass)}
            />
          )
        )}
        <Shade boxes={boxes} glass={glass} />
        {lamp === undefined &&
          boxes.map((box, index) => (
            <button
              aria-description="Arrow keys move it. With Ctrl they size it, and with Shift they go further."
              aria-label={`Box ${String(index + 1)}`}
              aria-pressed={box.id === selected?.id}
              className={boxStyles}
              key={box.id}
              onFocus={() => {
                onSelect(box.id);
              }}
              onKeyDown={(event) => {
                onKey(event, box);
              }}
              onPointerDown={(event) => {
                if (onPick === undefined) {
                  grab(event, Drag.Move(pointAt(event), box));
                  onSelect(box.id);
                }
              }}
              style={{
                ...placeOf(box, glass),
                rotate: `${String(box.angle)}deg`,
              }}
              type="button"
            >
              <BoxPictureView
                box={box}
                files={files}
                picture={pictures.get(box.id)}
              />
              <span className={edgeStyles} />
              {boxes.length > 1 && (
                <span className={numberStyles}>{index + 1}</span>
              )}
              {box.id === selected?.id &&
                onPick === undefined &&
                GRIPS.map((grip) => (
                  <span
                    className={gripStyles}
                    key={`${String(grip.x)} ${String(grip.y)}`}
                    onPointerDown={(event) => {
                      grab(event, Drag.Resize(pointAt(event), box, grip));
                    }}
                    style={{
                      cursor: cursorOf(grip),
                      insetBlockStart: `${String((grip.y + 1) * 50)}%`,
                      insetInlineStart: `${String((grip.x + 1) * 50)}%`,
                    }}
                  />
                ))}
            </button>
          ))}
        {onPick !== undefined && preview !== undefined && (
          <SpotPicker
            glass={glass}
            onPick={onPick}
            start={middleOf(selected ?? { ...glass, x: 0, y: 0 })}
          />
        )}
        {lamp !== undefined && (
          <span
            className={lampStyles}
            style={{ transform: `translateY(${String(lamp - 100)}%)` }}
          />
        )}
      </div>
    </div>
  );
};

/** Darkens the glass outside the boxes. */
const Shade = ({ boxes, glass }: Pick<Props, "boxes" | "glass">) => (
  <svg
    aria-hidden
    className={shadeStyles}
    preserveAspectRatio="none"
    viewBox={`0 0 ${String(glass.width)} ${String(glass.height)}`}
  >
    {boxes.length > 0 && (
      <path
        d={[
          `M0 0H${String(glass.width)}V${String(glass.height)}H0Z`,
          ...boxes.map(
            (box) =>
              `M${cornersOf(box)
                .map(({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`)
                .join("L")}Z`,
          ),
        ].join("")}
        fillRule="evenodd"
      />
    )}
  </svg>
);

type PictureProps = {
  box: Box;
  files: PageFiles;
  picture: BoxPicture | undefined;
};

/** The box as it will come out, unless it moved since its picture was made. */
const BoxPictureView = ({ box, files, picture }: PictureProps) => {
  const url = usePictureUrl(files, picture?.path);
  return url !== undefined &&
    picture !== undefined &&
    isSamePlace(picture.box, box) ? (
    <img alt="" className={pictureStyles} draggable={false} src={url} />
  ) : undefined;
};

const isSamePlace = (one: Box, other: Box): boolean =>
  (["angle", "height", "width", "x", "y"] as const).every(
    (key) => one[key] === other[key],
  );

const draggedBox = (drag: Drag, point: Point, glass: Size): Box | undefined => {
  const by = { x: point.x - drag.from.x, y: point.y - drag.from.y };
  switch (drag.kind) {
    case DragKind.Draw: {
      return drawnBox(drag.id, drag.from, point, glass);
    }
    case DragKind.Move: {
      return movedBox(drag.box, by, glass);
    }
    case DragKind.Resize: {
      return resizedBox(drag.box, drag.grip, by, glass);
    }
  }
};

const middleOf = ({ height, width, x, y }: Region): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});

const placeOf = (region: Region, glass: Size) => ({
  blockSize: `${String((region.height / glass.height) * 100)}%`,
  inlineSize: `${String((region.width / glass.width) * 100)}%`,
  insetBlockStart: `${String((region.y / glass.height) * 100)}%`,
  insetInlineStart: `${String((region.x / glass.width) * 100)}%`,
});

const cursorOf = ({ x, y }: Grip): string =>
  `${["n", "", "s"][y + 1] ?? ""}${["w", "", "e"][x + 1] ?? ""}-resize`;

/** The corner the keyboard sizes a box by. */
const FAR_CORNER: Grip = { x: 1, y: 1 };

const GRIPS: readonly Grip[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
];

const roomStyles = css({
  containerType: "size",
  display: "grid",
  flex: "1 1 0",
  minBlockSize: 60,
  minInlineSize: 0,
  overflow: "auto",
  placeItems: "safe center",
});

const bedStyles = css({
  "&[data-picking]": { cursor: "cell" },
  backgroundColor: "fillSubtle",
  borderRadius: "md",
  boxShadow: "0 0 0 1px {colors.border}",
  cursor: "crosshair",
  overflow: "hidden",
  position: "relative",
  touchAction: "none",
  userSelect: "none",
});

const emptyStyles = center({
  inset: 0,
  pointerEvents: "none",
  position: "absolute",
});

const rawStyles = css({ position: "absolute" });

const shadeStyles = css({
  blockSize: "100%",
  fill: "black",
  inlineSize: "100%",
  inset: 0,
  opacity: 0.42,
  pointerEvents: "none",
  position: "absolute",
});

const boxStyles = css({
  "[data-picking] &": { pointerEvents: "none" },
  background: "none",
  borderStyle: "none",
  cursor: "move",
  outline: "none",
  padding: 0,
  position: "absolute",
});

const pictureStyles = css({
  blockSize: "100%",
  display: "block",
  inlineSize: "100%",
  pointerEvents: "none",
});

// Over the picture, whose edges it follows. The focus ring is inside, as the
// glass would cut off one round a box that fills it.
const edgeStyles = css({
  ":focus-visible > &": {
    outline: "{spacing.0.5} solid {colors.accent}",
    outlineOffset: -1.5,
  },
  "[aria-pressed=true] > &": {
    boxShadow: "inset 0 0 0 {spacing.0.5} {colors.accent}",
  },
  boxShadow: "inset 0 0 0 1px white, 0 0 0 1px black",
  inset: 0,
  pointerEvents: "none",
  position: "absolute",
});

const numberStyles = center({
  "[aria-pressed=true] > &": { backgroundColor: "accent" },
  backgroundColor: "black",
  blockSize: 5,
  borderRadius: "full",
  color: "white",
  fontSize: "xs",
  fontWeight: "semibold",
  insetBlockStart: 1.5,
  insetInlineStart: 1.5,
  minInlineSize: 5,
  pointerEvents: "none",
  position: "absolute",
});

const gripStyles = center({
  "&::after": {
    backgroundColor: "white",
    blockSize: 2.5,
    border: "{spacing.0.5} solid {colors.accent}",
    borderRadius: "full",
    content: '""',
    inlineSize: 2.5,
  },
  blockSize: 5,
  inlineSize: 5,
  position: "absolute",
  translate: "-50% -50%",
});

const lampStyles = css({
  backgroundImage:
    "linear-gradient(to top, color-mix(in oklab, {colors.accent} 70%, white), color-mix(in oklab, {colors.accent} 14%, transparent) {spacing.4})",
  blockSize: "100%",
  inlineSize: "100%",
  inset: 0,
  pointerEvents: "none",
  position: "absolute",
  transition: "transform {durations.normal} {easings.linear}",
});
