// The network settings a shell changes one at a time. The rest of the network
// is `@domicile-desktop/system-network`'s. See docs/SHELL-SYSTEM-ACCESS.md.

import type { System } from "./system-calls";

export type NetworkSettings = {
  /**
   * Sets whether NetworkManager joins the Wi-Fi network saved as `profile`, its
   * object path, by itself. Refused while the desktop is locked.
   */
  setAutoJoin: System["setWifiAutoJoin"];
};

export const network = (
  calls: Pick<System, "setWifiAutoJoin">,
): NetworkSettings => ({
  setAutoJoin: (profile, autoJoin) => calls.setWifiAutoJoin(profile, autoJoin),
});
