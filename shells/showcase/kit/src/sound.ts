// The keys that change the volume.

import { logger } from "@domicile-desktop/sdk/logger";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { deskSound, useAudio } from "@domicile-desktop/system-audio/react";

import { soundReadout } from "./readouts";

const log = logger("showcase");

/** Changes the default output's volume, if there is one. */
export const useVolume = () => {
  const domicile = useDomicile();
  const output = soundReadout(useAudio());
  const say = (asked: Promise<unknown>) => {
    asked.catch((error: unknown) => {
      log.error("the volume did not change", error);
    });
  };
  return {
    /** Up or down, in percent. */
    changeVolume: (by: number) => {
      if (output !== undefined) {
        say(
          deskSound(domicile).sound.setVolume(
            output.id,
            volumeAfter(output.percent, by),
          ),
        );
      }
    },
    toggleMuted: () => {
      if (output !== undefined) {
        say(deskSound(domicile).sound.setMuted(output.id, !output.muted));
      }
    },
  };
};

/** `percent` moved `by`, as the fraction the sound server takes. */
export const volumeAfter = (percent: number, by: number): number =>
  Math.min(Math.max(percent + by, 0), 100) / 100;
