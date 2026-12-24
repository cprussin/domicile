// Each box on the preview as it will come out, remade as the settings change.

import { useEffect, useRef, useState } from "react";
import type { Box } from "./boxes";
import { areaWithin } from "./boxes";
import type { Region } from "./driver";
import { recipeFor } from "./recipe";
import type { Preview } from "./scan-job";
import type { Histogram, ScannerService } from "./scanner-service";
import type { Settings } from "./settings";

/** One box's picture. */
export type BoxPicture = {
  /** What the picture is of, to tell whether the box has moved since. */
  box: Box;
  histogram: Histogram;
  path: string;
};

/** How long settings must hold still before pictures are remade. */
const SETTLE_MS = 80;

/** The most pixels a side a preview's picture has. */
const LONGEST = 1200;

type Options = {
  boxes: readonly Box[];
  /** Hears why a picture can't be made. */
  onFailure: (error: unknown) => void;
  preview: Preview | undefined;
  service: Pick<ScannerService, "develop" | "remove">;
  settings: Settings;
};

/** The boxes' pictures by box id, each until a newer one is made. */
export const usePreviewPictures = ({
  boxes,
  onFailure,
  preview,
  service,
  settings,
}: Options): ReadonlyMap<number, BoxPicture> => {
  const [pictures, setPictures] = useState<ReadonlyMap<number, BoxPicture>>(
    new Map(),
  );
  // What each picture was made from, so a box that did not change is not
  // remade.
  const made = useRef(new Map<number, { key: string; path: string }>());

  useEffect(() => {
    let current = true;
    const drop = (path: string) => {
      service.remove([path]).catch((error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: the service deletes the rest when it ends
        console.error(`cannot delete the preview ${path}`, error);
      });
    };
    const make = async (box: Box, from: Preview) => {
      const recipe = previewRecipe(settings, from, box);
      const key = JSON.stringify([from.page.path, recipe]);
      const old = made.current.get(box.id);
      if (current && old?.key !== key) {
        const { histogram, page } = await service.develop(
          from.page.path,
          recipe,
          LONGEST,
        );
        if (current) {
          made.current.set(box.id, { key, path: page.path });
          setPictures((all) =>
            new Map(all).set(box.id, { box, histogram, path: page.path }),
          );
          if (old !== undefined) {
            drop(old.path);
          }
        } else {
          drop(page.path);
        }
      }
    };
    const keep = new Set(
      preview === undefined ? [] : boxes.map(({ id }) => id),
    );
    for (const [id, { path }] of made.current) {
      if (!keep.has(id)) {
        made.current.delete(id);
        drop(path);
      }
    }
    setPictures((all) =>
      [...all.keys()].every((id) => keep.has(id))
        ? all
        : new Map([...all].filter(([id]) => keep.has(id))),
    );
    const timer = setTimeout(async () => {
      try {
        for (const box of preview === undefined ? [] : boxes) {
          await make(box, preview as Preview);
        }
      } catch (error) {
        if (current) {
          onFailure(error);
        }
      }
    }, SETTLE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [boxes, onFailure, preview, service, settings]);

  return pictures;
};

/**
 * The recipe for a box shown in its place on the glass, so neither turned nor
 * mirrored.
 */
export const previewRecipe = (
  settings: Settings,
  { dpi, region }: { dpi: number; region: Region },
  box: Box,
) =>
  recipeFor(
    { ...settings, mirror: false, turns: "none" },
    dpi,
    areaWithin(box, region),
  );
