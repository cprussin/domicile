import { useEffect, useState } from "react";

import type { FilesService, Openers } from "./files-service";

const NO_OPENERS: Openers = { apps: [], known: false };

/** The apps that open the file at `path`: none until the service tells. */
export const useOpeners = (
  service: Pick<FilesService, "openers">,
  path: string,
): Openers => {
  const [openers, setOpeners] = useState(NO_OPENERS);
  useEffect(() => {
    let current = true;
    service.openers(path).then(
      (found) => {
        if (current) {
          setOpeners(found);
        }
      },
      (error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: a double click still opens it; say why
        console.error(`cannot tell what opens ${path}`, error);
      },
    );
    return () => {
      current = false;
    };
  }, [path, service]);
  return openers;
};
