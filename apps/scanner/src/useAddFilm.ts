// Saving the film in the scanner as a stock: the user clicks a clear part of
// it, sees every frame with its tones, and names it.

import { useState } from "react";

import type { Box, Point } from "./boxes";
import type { Film } from "./films";
import { filmLevels, filmSettings } from "./films";
import type { Settings } from "./settings";
import type { SpotReader } from "./spot-color";
import { spotColor, tonesIn } from "./spot-color";

export enum AddingFilm {
  /** Until the user clicks clear film. */
  Clicking,
  Naming,
}

export type AddFilmState = {
  adding: AddingFilm | undefined;
  start: () => void;
  stop: () => void;
  /** Takes the point of the glass clicked, in millimeters. */
  click: (point: Point) => Promise<void>;
  save: (name: string) => void;
};

type Options = {
  change: (settings: Partial<Settings>) => void;
  /** Hears the film to keep. */
  onFilm: (film: Film) => void;
  /** `undefined` until there is a preview. */
  reader: SpotReader | undefined;
  /** The frame whose tones the film's are set by. */
  selected: Box | undefined;
  settings: Settings;
};

export const useAddFilm = ({
  change,
  onFilm,
  reader,
  selected,
  settings,
}: Options): AddFilmState => {
  const [adding, setAdding] = useState<AddingFilm>();
  // What the click changed, to put back when the film isn't kept.
  const [before, setBefore] = useState<Partial<Settings>>({});
  return {
    adding,
    click: async (point) => {
      if (reader !== undefined && selected !== undefined) {
        // Fixing the frame would hide what the film itself does to it.
        const plain = {
          ...reader,
          settings: { ...reader.settings, fix: false },
        };
        const clear = await spotColor(plain, around(point), MIDDLE);
        const tones = await tonesIn(plain, within(selected));
        const { fix, levels, stock } = settings;
        setBefore({ fix, levels, stock });
        change({
          fix: false,
          levels: filmLevels(settings.film, clear, tones),
          stock: undefined,
        });
        setAdding(AddingFilm.Naming);
      }
    },
    save: (name) => {
      const film: Film = {
        id: crypto.randomUUID(),
        kind: settings.film,
        levels: settings.levels,
        name,
      };
      onFilm(film);
      change(filmSettings(film));
      setAdding(undefined);
    },
    start: () => {
      setBefore({});
      setAdding(AddingFilm.Clicking);
    },
    stop: () => {
      change(before);
      setAdding(undefined);
    },
  };
};

/** A square millimeter round `point`. */
const around = ({ x, y }: Point): Box => ({
  angle: 0,
  height: 1,
  id: 0,
  width: 1,
  x: x - 0.5,
  y: y - 0.5,
});

/** `box` less a little of each side, where the holder can show. */
const within = (box: Box): Box => {
  const by = Math.min(box.width, box.height) * EDGE;
  return {
    ...box,
    height: box.height - 2 * by,
    width: box.width - 2 * by,
    x: box.x + by,
    y: box.y + by,
  };
};

const EDGE = 0.04;

const MIDDLE = { x: 0.5, y: 0.5 };
