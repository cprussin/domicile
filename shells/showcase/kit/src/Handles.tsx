import { ResizeEdge } from "@domicile-desktop/sdk/window-state";
import type { CSSProperties } from "react";

import type { Press } from "./drag";
import { pressOf } from "./drag";

type Props = {
  /** How far a handle reaches to each side of the window's edge. */
  reach: number;
  onPull: (edge: ResizeEdge, press: Press) => void;
};

/** What a window's edges and corners are pulled by, around its frame. */
export const Handles = ({ onPull, reach }: Props) =>
  placesOf(reach).map(({ cursor, edge, ...place }) => (
    <div
      data-handle=""
      key={edge}
      onPointerDown={(event) => {
        if (event.button === 0) {
          event.preventDefault();
          event.stopPropagation();
          onPull(edge, pressOf(event));
        }
      }}
      style={{ cursor, position: "absolute", ...place }}
    />
  ));

const placesOf = (
  reach: number,
): readonly (CSSProperties & { edge: ResizeEdge })[] => {
  const thick = 2 * reach;
  const corner = 3 * reach;
  const out = -reach;
  return [
    {
      cursor: "ns-resize",
      edge: ResizeEdge.Top,
      height: thick,
      left: 0,
      right: 0,
      top: out,
    },
    {
      bottom: out,
      cursor: "ns-resize",
      edge: ResizeEdge.Bottom,
      height: thick,
      left: 0,
      right: 0,
    },
    {
      bottom: 0,
      cursor: "ew-resize",
      edge: ResizeEdge.Left,
      left: out,
      top: 0,
      width: thick,
    },
    {
      bottom: 0,
      cursor: "ew-resize",
      edge: ResizeEdge.Right,
      right: out,
      top: 0,
      width: thick,
    },
    {
      cursor: "nwse-resize",
      edge: ResizeEdge.TopLeft,
      height: corner,
      left: out,
      top: out,
      width: corner,
    },
    {
      cursor: "nesw-resize",
      edge: ResizeEdge.TopRight,
      height: corner,
      right: out,
      top: out,
      width: corner,
    },
    {
      bottom: out,
      cursor: "nesw-resize",
      edge: ResizeEdge.BottomLeft,
      height: corner,
      left: out,
      width: corner,
    },
    {
      bottom: out,
      cursor: "nwse-resize",
      edge: ResizeEdge.BottomRight,
      height: corner,
      right: out,
      width: corner,
    },
  ];
};
