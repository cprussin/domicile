// Opens Domicile's own apps, Settings and History, by their addresses.

import type { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";

type Desk = {
  readonly apps: Pick<ReturnType<typeof useDomicile>["apps"], "openLink">;
};

/** Opens Settings, on `page` of it when given, such as `privacy`. */
export const openSettings = (domicile: Desk, page = ""): void => {
  open(domicile, `domicile://settings/${page}`);
};

export const openHistory = (domicile: Desk): void => {
  open(domicile, "domicile://history");
};

const open = ({ apps }: Desk, address: string) => {
  apps
    .openLink(address)
    .then((opened) => {
      opened.match({
        Err: (error) => {
          throw new Error(error.message);
        },
        Ok: () => undefined,
      });
    })
    .catch((error: unknown) => {
      // biome-ignore lint/suspicious/noConsole: surfacing a failed launch
      console.error(`Could not open ${address}`, error);
    });
};
