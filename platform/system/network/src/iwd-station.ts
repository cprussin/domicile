// What iwd says a Wi-Fi station is doing.

import { z } from "zod";

export const stationStateSchema = z.enum([
  "connected",
  "connecting",
  "disconnected",
  "disconnecting",
  "roaming",
]);

type StationState = z.infer<typeof stationStateSchema>;

/**
 * Whether a station in `state` is on its network. iwd names the network a
 * station is joining as its connected one before it is.
 */
export const isOnline = (state: StationState): boolean => {
  switch (state) {
    case "connected":
    case "roaming": {
      return true;
    }
    case "connecting":
    case "disconnecting":
    case "disconnected": {
      return false;
    }
  }
};
