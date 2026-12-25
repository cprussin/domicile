// What a status line says of the machine, in whole percents.

import type { Option, Result } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import type { Audio } from "@domicile-desktop/system-audio/audio";
import { useAudio } from "@domicile-desktop/system-audio/react";
import type { Battery } from "@domicile-desktop/system-battery/battery";
import { useBattery } from "@domicile-desktop/system-battery/react";
import type { Network } from "@domicile-desktop/system-network/network";
import { LinkKind } from "@domicile-desktop/system-network/network";
import { useNetwork } from "@domicile-desktop/system-network/react";

export type Readouts = {
  battery: { percent: number; charging: boolean } | undefined;
  /** `percent` is a Wi-Fi network's strength. */
  network: { name: string; percent: number | undefined } | undefined;
  sound: { id: string; percent: number; muted: boolean } | undefined;
};

/** Each `undefined` until its service answers, or for a machine without one. */
export const useReadouts = (): Readouts => ({
  battery: batteryReadout(useBattery()),
  network: networkReadout(useNetwork()),
  sound: soundReadout(useAudio()),
});

export const batteryReadout = (
  battery: Option<Battery> | undefined,
): Readouts["battery"] =>
  battery?.match({
    None: () => undefined,
    Some: ({ charge, charging }) => ({ charging, percent: percent(charge) }),
  });

export const networkReadout = (
  network: Result<Network, SystemError> | undefined,
): Readouts["network"] =>
  network?.match({ Err: () => undefined, Ok: ({ link }) => linkReadout(link) });

const linkReadout = (link: Network["link"]): Readouts["network"] => {
  switch (link.kind) {
    case LinkKind.None: {
      return { name: "Offline", percent: undefined };
    }
    case LinkKind.Wired: {
      return { name: "Wired", percent: undefined };
    }
    case LinkKind.Wifi: {
      return { name: link.ssid, percent: percent(link.strength) };
    }
    case LinkKind.Other: {
      return { name: link.name, percent: undefined };
    }
  }
};

export const soundReadout = (audio: Audio | undefined): Readouts["sound"] => {
  const output = audio?.outputs.find((each) => each.default);
  return output === undefined
    ? undefined
    : { id: output.id, muted: output.muted, percent: percent(output.volume) };
};

const percent = (fraction: number): number => Math.round(fraction * 100);
