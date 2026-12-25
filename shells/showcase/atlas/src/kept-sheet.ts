// What the user has put on the map, kept between runs.

import { kept } from "@domicile-desktop/showcase-kit/kept";
import { z } from "zod";

import type { Camera } from "./camera";

const point = { x: z.number(), y: z.number() };

const NOTE = z.object({ ...point, id: z.string(), text: z.string() });
const PLACE = z.object({ ...point, id: z.string(), name: z.string() });
const BOX = z.object({ ...point, height: z.number(), width: z.number() });

export type Note = z.infer<typeof NOTE>;
export type Place = z.infer<typeof PLACE>;

const SHEET = z.object({
  notes: z.array(NOTE).readonly(),
  places: z.array(PLACE).readonly(),
  /**
   * Where each window is, by its `OpenWindow.toplevelId`, the last ones opened
   * last.
   */
  windows: z.array(z.tuple([z.string(), BOX])).readonly(),
});

export type KeptSheet = z.infer<typeof SHEET>;

/** Where a new desk opens. */
export const START: Camera = { x: 5000, y: 2500, zoom: 1 };

export const keptSheet = kept<KeptSheet>("atlas.sheet.v1", SHEET, {
  notes: [],
  places: [{ id: "home", name: "Home", x: 4330, y: 2860 }],
  windows: [],
});

export const keptCamera = kept<Camera>(
  "atlas.camera.v1",
  z.object({ ...point, zoom: z.number() }),
  START,
);
