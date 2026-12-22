// Which scanner is open, and how the user gets to one.

import { useCallback, useEffect, useRef, useState } from "react";

import type { Device, ScannerOption, ScannerService } from "./scanner-service";
import type { Store } from "./store";
import type { Failure } from "./trouble";
import { failureOf } from "./trouble";

export enum ScannersKind {
  /** Looking for scanners. */
  Looking,
  /** Choosing among those found, which may be none. */
  Choosing,
  Opening,
  Open,
}

const Scanners = {
  Choosing: (devices: Device[], failure: Failure | undefined) => ({
    devices,
    failure,
    kind: ScannersKind.Choosing as const,
  }),
  Looking: () => ({ kind: ScannersKind.Looking as const }),
  Open: (device: Device, options: ScannerOption[]) => ({
    device,
    kind: ScannersKind.Open as const,
    options,
  }),
  Opening: (device: Device) => ({
    device,
    kind: ScannersKind.Opening as const,
  }),
};

export type Scanners = ReturnType<(typeof Scanners)[keyof typeof Scanners]>;

export type UseScanners = {
  scanners: Scanners;
  /** Lists the scanners again, leaving the one open. */
  look: () => void;
  open: (device: Device) => void;
};

/** Opens the scanner used last, or the only one there is, or lists them. */
export const useScanners = (
  service: ScannerService,
  { scanner: last }: Pick<Store, "scanner">,
): UseScanners => {
  const [scanners, setScanners] = useState<Scanners>(Scanners.Looking);
  // Bumped by each request, so an older one's answer is dropped.
  const latest = useRef(0);

  const start = useCallback(
    (now: Scanners, work: () => Promise<Scanners>, doing: string) => {
      latest.current += 1;
      const mine = latest.current;
      const settle = (next: Scanners) => {
        if (latest.current === mine) {
          setScanners(next);
        }
      };
      setScanners(now);
      work().then(settle, (error: unknown) => {
        settle(Scanners.Choosing([], failureOf(error, doing)));
      });
    },
    [],
  );

  const opened = useCallback(
    async (device: Device) => {
      const options = await service.open(device.name);
      last.write(device);
      return Scanners.Open(device, options);
    },
    [service, last],
  );

  const found = useCallback(
    async () => Scanners.Choosing(await service.devices(), undefined),
    [service],
  );

  const look = useCallback(() => {
    start(Scanners.Looking(), found, "Can't look for scanners");
  }, [start, found]);

  const open = useCallback(
    (device: Device) => {
      start(
        Scanners.Opening(device),
        () => opened(device),
        "Can't open this scanner",
      );
    },
    [start, opened],
  );

  useEffect(() => {
    const device = last.read();
    if (device === undefined) {
      look();
    } else {
      start(
        Scanners.Opening(device),
        () =>
          opened(device).catch((error: unknown) => {
            // biome-ignore lint/suspicious/noConsole: another scanner is offered instead; say why
            console.error("cannot open the scanner used last", error);
            return found();
          }),
        "Can't look for scanners",
      );
    }
    return () => {
      latest.current += 1;
    };
  }, [last, look, start, opened, found]);

  return { look, open, scanners };
};
