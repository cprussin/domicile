import { useEffect, useState } from "react";

import type { DeskKey } from "./desk-keys";
import { deskKeys } from "./desk-keys";
import type { Extensions } from "./extensions";
import type { SettingsHost } from "./host";

/** Every key on the desk, listed again when an extension changes. */
export const useDeskKeys = (extensions: Extensions, host: SettingsHost) => {
  const [keys, setKeys] = useState<DeskKey[] | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(undefined);

  useEffect(() => {
    const list = () => {
      Promise.all([host.deskKeys(), extensions.list()]).then(
        ([held, installed]) => {
          setKeys(deskKeys(held, installed));
          setFailure(undefined);
        },
        (error: unknown) => {
          setFailure(error);
        },
      );
    };
    list();
    return extensions.onChange(list);
  }, [extensions, host]);

  return { failure, keys };
};
