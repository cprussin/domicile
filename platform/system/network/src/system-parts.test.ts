import { describe, expect, it } from "bun:test";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import {
  lockScreenReadouts,
  recordingHost,
  unlockedCalls,
} from "@domicile-desktop/test-support/lock-screen-readouts";

import { readAddresses } from "./interfaces";
import { watchIwd } from "./iwd";
import { watchIwdWifi } from "./iwd-wifi";
import { watchNetwork } from "./network";
import { watchNetworkManager } from "./networkmanager";
import { checkPortal } from "./portal";
import {
  connectWifi,
  disconnectWifi,
  forgetWifi,
  scanWifi,
  setWifiAutoJoin,
  setWifiEnabled,
  watchWifi,
} from "./wifi";
import type { SavedWifi, WifiDevice, WifiNetwork } from "./wifi-state";
import { WifiBackend, WifiSecurity } from "./wifi-state";
import { watchWpaSupplicant } from "./wpa-supplicant";

type Answers = Record<string, readonly unknown[]>;

const v = (signature: string, value: unknown) => ({ signature, value });

const BUS = "/org/freedesktop/DBus";
const NM = "/org/freedesktop/NetworkManager";
const NM_DEVICE = `${NM}/Devices/3`;
const NM_POINT = `${NM}/AccessPoint/12`;
const NM_PROFILE = `${NM}/Settings/4`;
const NM_ACTIVE = `${NM}/ActiveConnection/2`;
const NM_IP4 = `${NM}/IP4Config/7`;
const IWD_DEVICE = "/net/connman/iwd/0/3";
const IWD_HOME = `${IWD_DEVICE}/486f6d65_psk`;
const IWD_CAFE = `${IWD_DEVICE}/43616665_open`;
const IWD_KNOWN = "/net/connman/iwd/486f6d65_psk";
const WPA = "/fi/w1/wpa_supplicant1";
const WLAN0 = `${WPA}/Interfaces/0`;
const BSS = `${WLAN0}/BSSs/12`;

const HOME_NAME = [72, 111, 109, 101];

/** A laptop on its home Wi-Fi, as NetworkManager has it. */
const NETWORK_MANAGER: Answers = {
  [`${NM_ACTIVE} GetAll`]: [
    {
      Id: v("s", "Home"),
      SpecificObject: v("o", NM_POINT),
      // Up, so joining it settles.
      State: v("u", 2),
      Type: v("s", "802-11-wireless"),
    },
  ],
  [`${NM_DEVICE} GetAll`]: [
    {
      AccessPoints: v("ao", [NM_POINT]),
      ActiveAccessPoint: v("o", NM_POINT),
      AvailableConnections: v("ao", [NM_PROFILE]),
      Bitrate: v("u", 866_700),
      DeviceType: v("u", 2),
      HwAddress: v("s", "A4:C3:F0:85:AC:2D"),
      Interface: v("s", "wlan0"),
      Ip4Config: v("o", NM_IP4),
      // On its network.
      State: v("u", 100),
    },
  ],
  [`${NM_IP4} GetAll`]: [
    {
      AddressData: v("aa{sv}", []),
      Gateway: v("s", ""),
      NameserverData: v("aa{sv}", []),
    },
  ],
  [`${NM_POINT} GetAll`]: [
    {
      Flags: v("u", 1),
      Frequency: v("u", 5180),
      RsnFlags: v("u", 392),
      Ssid: v("ay", HOME_NAME),
      Strength: v("y", 72),
      WpaFlags: v("u", 0),
    },
  ],
  [`${NM_PROFILE} GetSettings`]: [{ connection: {} }],
  [`${NM} ActivateConnection`]: [NM_ACTIVE],
  [`${NM} AddAndActivateConnection`]: [NM_PROFILE, NM_ACTIVE],
  [`${NM} GetAll`]: [
    {
      Connectivity: v("u", 4),
      PrimaryConnection: v("o", NM_ACTIVE),
      WirelessEnabled: v("b", true),
    },
  ],
  [`${NM} GetDevices`]: [[NM_DEVICE]],
  [`${NM}/Settings ListConnections`]: [[NM_PROFILE]],
};

/** The same laptop, as iwd has it. */
const IWD: Answers = {
  [`${IWD_DEVICE} GetDiagnostics`]: [
    { Frequency: v("u", 5180), RxBitrate: v("u", 8667) },
  ],
  [`${IWD_DEVICE} GetOrderedNetworks`]: [[[IWD_HOME, -5600]]],
  "/ GetManagedObjects": [
    {
      [IWD_DEVICE]: {
        "net.connman.iwd.Device": {
          Address: v("s", "a4:c3:f0:85:ac:2d"),
          Mode: v("s", "station"),
          Name: v("s", "wlan0"),
          Powered: v("b", true),
        },
        "net.connman.iwd.Station": {
          ConnectedNetwork: v("o", IWD_HOME),
          Scanning: v("b", false),
          State: v("s", "connected"),
        },
        "net.connman.iwd.StationDiagnostic": {},
      },
      [IWD_HOME]: {
        "net.connman.iwd.Network": {
          Connected: v("b", true),
          KnownNetwork: v("o", IWD_KNOWN),
          Name: v("s", "Home"),
          Type: v("s", "psk"),
        },
      },
    },
  ],
};

const WPA_SUPPLICANT: Answers = {
  [`${BSS} GetAll`]: [{ Signal: v("n", -64), SSID: v("ay", HOME_NAME) }],
  [`${WLAN0} GetAll`]: [
    { CurrentBSS: v("o", BSS), State: v("s", "completed") },
  ],
  [`${WPA} GetAll`]: [{ Interfaces: v("ao", [WLAN0]) }],
};

const network = (path: string, profile: string | undefined): WifiNetwork => ({
  connected: false,
  id: path,
  path,
  profile,
  secured: true,
  ssid: "Home",
  strength: 0.72,
});

const saved = (profile: string): SavedWifi => ({
  autoJoin: true,
  lastUsed: undefined,
  profile,
  security: WifiSecurity.Password,
  ssid: "Home",
});

describe("a network panel", () => {
  it("sends only the recorded calls", async () => {
    const { host, sent } = recordingHost({
      ...IWD,
      ...NETWORK_MANAGER,
      ...WPA_SUPPLICANT,
      [`${BUS} NameHasOwner`]: [false],
    });
    const domicile = appDesktop(host);
    /** Runs `watch` until it first reports, which it must do with an `Ok`. */
    const once = async (
      watch: (
        on: (found: {
          match: (cases: {
            Err: (error: { message: string }) => void;
            Ok: () => void;
          }) => void;
        }) => void,
      ) => () => void,
    ) => {
      const { promise, reject, resolve } = Promise.withResolvers<void>();
      const stop = watch((found) => {
        found.match({
          Err: ({ message }) => {
            reject(new Error(message));
          },
          Ok: resolve,
        });
      });
      await promise;
      stop();
    };

    // With none of the three running, each name is asked about.
    await once((on) => watchNetwork(domicile, on));
    await once((on) => watchNetworkManager(domicile, on));
    await once((on) => watchIwd(domicile, on));
    await once((on) => watchIwdWifi(domicile, on));
    await once((on) => watchWpaSupplicant(domicile, on));
    const wifiHost = (owner: boolean) =>
      recordingHost({
        ...IWD,
        ...NETWORK_MANAGER,
        [`${BUS} NameHasOwner`]: [owner],
      });
    const managed = wifiHost(true);
    await once((on) => watchWifi(appDesktop(managed.host), on));

    const byNetworkManager: WifiDevice = {
      backend: WifiBackend.NetworkManager,
      device: NM_DEVICE,
      interface: "wlan0",
    };
    const byIwd: WifiDevice = {
      backend: WifiBackend.Iwd,
      device: IWD_DEVICE,
      interface: "wlan0",
    };
    const nmHome = network(NM_POINT, NM_PROFILE);
    const nmCafe = { ...network(NM_POINT, undefined), secured: false };
    await setWifiEnabled(domicile, byNetworkManager, true);
    await scanWifi(domicile, byNetworkManager);
    await connectWifi(domicile, byNetworkManager, nmHome, undefined);
    await connectWifi(domicile, byNetworkManager, nmCafe, undefined);
    const nmNew = network(NM_POINT, undefined);
    await connectWifi(domicile, byNetworkManager, nmNew, "hunter22");
    await setWifiAutoJoin(domicile, byNetworkManager, saved(NM_PROFILE), false);
    await disconnectWifi(domicile, byNetworkManager);
    await forgetWifi(domicile, byNetworkManager, saved(NM_PROFILE));

    const iwdHome = network(IWD_HOME, IWD_KNOWN);
    const iwdCafe = { ...network(IWD_CAFE, undefined), secured: false };
    const iwdNew = network(IWD_HOME, undefined);
    await setWifiEnabled(domicile, byIwd, true);
    await scanWifi(domicile, byIwd);
    await connectWifi(domicile, byIwd, iwdHome, undefined);
    await connectWifi(domicile, byIwd, iwdCafe, undefined);
    await connectWifi(domicile, byIwd, iwdNew, "hunter22");
    await setWifiAutoJoin(domicile, byIwd, saved(IWD_KNOWN), false);
    await disconnectWifi(domicile, byIwd);
    await forgetWifi(domicile, byIwd, saved(IWD_KNOWN));

    await readAddresses(domicile);
    await checkPortal(domicile);

    expect(distinct([...sent, ...managed.sent])).toEqual(
      distinct([
        ...lockScreenReadouts("system-network"),
        ...unlockedCalls("system-network"),
      ]),
    );
  });
});

/** Each call once, in a stable order: reads overlap and repeat. */
const distinct = (calls: readonly unknown[]): string[] =>
  [
    ...new Set(
      calls.map((call) =>
        JSON.stringify(Object.entries(call as object).toSorted()),
      ),
    ),
  ].toSorted();
