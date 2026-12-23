import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import type { Listening } from "@domicile-desktop/sdk/system";
import { watchAmbientLight } from "./watch-ambient-light";

const log = logger("brightness");

/**
 * Calls `onLux` with the room's light now and after each change, and returns
 * what stops it. Never called on a machine without a sensor. Failures are
 * logged.
 */
export type AmbientLight = (onLux: (lux: number) => void) => () => void;

/** The ambient light sensor through `domicile`'s D-Bus. */
export const hostAmbientLight =
  (
    domicile: Domicile,
    watch: typeof watchAmbientLight = watchAmbientLight,
  ): AmbientLight =>
  (onLux) => {
    const started = watch(domicile).then((result) =>
      result.match<Listening<number> | undefined>({
        Err: (error) => {
          logFailure(error);
          return undefined;
        },
        Ok: (found) =>
          found.match({
            None: () => undefined,
            Some: (light) => {
              readEach(light.items.getReader(), onLux).catch(logFailure);
              return light;
            },
          }),
      }),
    );
    return () => {
      started
        .then((light) => {
          light?.stop();
        })
        .catch(logFailure);
    };
  };

const readEach = async (
  reader: ReadableStreamDefaultReader<number>,
  onLux: (lux: number) => void,
): Promise<void> => {
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    onLux(read.value);
  }
};

const logFailure = (error: unknown): void => {
  log.error("could not read the ambient light sensor", error);
};
