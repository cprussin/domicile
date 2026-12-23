// The scanner profiles made from color cards, which the service keeps.

import { useCallback, useEffect, useState } from "react";

import type { ScannerService } from "./scanner-service";

export type Profiles = {
  paths: readonly string[];
  /** Lists them again. */
  look: () => void;
};

export const useProfiles = (
  service: Pick<ScannerService, "profiles">,
  onFailure: (error: unknown, doing: string) => void,
): Profiles => {
  const [paths, setPaths] = useState<readonly string[]>([]);
  const look = useCallback(() => {
    service.profiles().then(setPaths, (error: unknown) => {
      onFailure(error, "Can't list your scanner profiles");
    });
  }, [service, onFailure]);
  useEffect(look, [look]);
  return { look, paths };
};
