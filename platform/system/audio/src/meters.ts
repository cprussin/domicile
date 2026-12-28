// Level meters: how loud each metered id is, gathered into one report.

import { logger } from "@domicile-desktop/sdk/logger";
import type { SoundSource } from "@domicile-desktop/sdk/sound-source";
import { SoundSourceKind } from "@domicile-desktop/sdk/sound-source";
import type { Listening, SystemError } from "@domicile-desktop/sdk/system";
import { WatchState } from "@domicile-desktop/sdk/system";

import type {
  AudioDesktop,
  Levels,
  Meters,
  Report,
  Timing,
} from "./sound-server";

const log = logger("audio");

/** A source being metered, and how loud it was since the last report. */
type Metering = {
  source: SoundSource;
  /** `undefined` until it has been heard. */
  loudest: number | undefined;
  watch: WatchState<number>;
};

/** See `SoundServer.meters`. */
export const meters = (
  domicile: AudioDesktop,
  onLevels: (levels: Levels) => void,
  timing: Pick<Timing, "reopenMs" | "tickMs">,
  report: Report,
): Meters => {
  const running = new Map<string, Metering>();
  const said = { cannotMeter: false };
  const ticking = setInterval(() => {
    const levels = levelsOf(running);
    if (levels.size > 0) {
      onLevels(levels);
    }
  }, timing.tickMs);
  // The sound server's restart ends every meter, and brings its devices back
  // under the same ids, so nothing else would start their meters again.
  const start = (id: string, source: SoundSource) => {
    const metering = listenTo(domicile, source, report, said, () => {
      setTimeout(() => {
        if (running.get(id) === metering) {
          start(id, source);
        }
      }, timing.reopenMs);
    });
    running.set(id, metering);
  };
  return {
    // A meter whose source changed restarts: a stream moved to another
    // device keeps its id.
    meter: (wanted) => {
      for (const [id, kept] of running) {
        const source = wanted.get(id);
        if (source === undefined || !sameSource(source, kept.source)) {
          kept.watch.stop();
          running.delete(id);
        }
      }
      for (const [id, source] of wanted) {
        if (!running.has(id)) {
          start(id, source);
        }
      }
    },
    stop: () => {
      clearInterval(ticking);
      for (const kept of running.values()) {
        kept.watch.stop();
      }
      running.clear();
    },
  };
};

/**
 * Meters `source`, and calls `onEnd` if its meter ends. One that cannot be
 * metered stays silent.
 */
const listenTo = (
  domicile: AudioDesktop,
  source: SoundSource,
  report: Report,
  said: { cannotMeter: boolean },
  onEnd: () => void,
): Metering => {
  const made: Metering = {
    loudest: undefined,
    source,
    watch: new WatchState(),
  };
  const cannot = (error: SystemError) => {
    if (!said.cannotMeter) {
      said.cannotMeter = true;
      report("the sound server cannot be metered", error.message);
    }
  };
  domicile.sound
    .loudness(source)
    .then((metered) =>
      metered.match({
        Err: (error) => {
          cannot(error);
          return Promise.resolve();
        },
        Ok: async (listening) => {
          made.watch.listen(listening);
          await listen(listening, made, cannot);
          onEnd();
        },
      }),
    )
    .catch((error: unknown) => {
      log.error("a level meter broke", error);
    });
  return made;
};

/** Keeps `metering.loudest` at the loudest `listening` heard, until it ends. */
const listen = async (
  listening: Listening<number>,
  metering: Metering,
  cannot: (error: SystemError) => void,
) => {
  for await (const loudness of listening.items) {
    metering.loudest = Math.max(metering.loudest ?? 0, loudness);
  }
  (await listening.ended).match({
    Err: cannot,
    Ok: () => {
      /* stopped by the caller */
    },
  });
};

/** Each meter's loudest since the last call, resetting it. Silent ones are left out. */
const levelsOf = (running: ReadonlyMap<string, Metering>): Levels =>
  new Map(
    [...running].flatMap(([id, metering]) => {
      const loudest = metering.loudest;
      metering.loudest = loudest === undefined ? undefined : 0;
      return loudest === undefined ? [] : [[id, loudest] as const];
    }),
  );

const sameSource = (a: SoundSource, b: SoundSource): boolean => {
  switch (a.kind) {
    case SoundSourceKind.Device:
      return b.kind === SoundSourceKind.Device && a.name === b.name;
    case SoundSourceKind.Stream:
      return b.kind === SoundSourceKind.Stream && a.index === b.index;
  }
};
