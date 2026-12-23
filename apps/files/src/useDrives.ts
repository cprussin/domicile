import { useCallback, useEffect, useState } from "react";

import type { Drive, Drives } from "./drives";
import type { FilesService, Space } from "./files-service";

/** The room on each mounted drive, by the folder it is at. */
export type Room = ReadonlyMap<string, Space>;

/** The drives plugged in, their room, and what measures that again. */
export const useDrives = (
  source: Drives,
  service: Pick<FilesService, "space">,
): { drives: readonly Drive[]; measure: () => void; room: Room } => {
  const [drives, setDrives] = useState<readonly Drive[]>([]);
  const [room, setRoom] = useState<Room>(new Map());
  useEffect(() => source.watch(setDrives), [source]);
  const measure = useCallback(() => {
    for (const { name, path } of drives) {
      if (path !== undefined) {
        service.space(path).then(
          (space) => {
            setRoom((current) => new Map([...current, [path, space]]));
          },
          (error: unknown) => {
            // biome-ignore lint/suspicious/noConsole: the sidebar leaves out its room; say why
            console.error(`cannot tell the room on ${name}`, error);
          },
        );
      }
    }
  }, [drives, service]);
  useEffect(measure, [measure]);
  return { drives, measure, room };
};
