import type { Result } from "@cprussin/option-result";
import { logger } from "@domicile-desktop/sdk/logger";
import type { Asked } from "@domicile-desktop/system-audio/asked";
import type { AudioError } from "@domicile-desktop/system-audio/audio-error";

const log = logger("volume");

/**
 * Sends a mixer request without waiting. The mixer follows the server's
 * state, so a refusal shows as the control not moving; it is logged.
 */
export const ask = (asking: Promise<Result<Asked, AudioError>>): void => {
  asking.then(
    (asked) => {
      asked.match({
        Err: (error) => {
          log.error("the sound server refused the mixer", error);
        },
        Ok: () => undefined,
      });
    },
    (error: unknown) => {
      log.error("the mixer could not ask the sound server", error);
    },
  );
};
