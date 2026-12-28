// The application that opens a link.

import type { Option, Result } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import type { AppsDesktop } from "./apps-desktop";

/**
 * The desktop file ID, without `.desktop`, of the application that opens the
 * address `url`: nothing when none does, or when it opens in a browser window.
 */
export const opener = async (
  { apps }: Pick<AppsDesktop, "apps">,
  url: string,
): Promise<Result<Option<string>, SystemError>> =>
  (await apps.linkOpener(url)).map((found) =>
    found.map((id) => id.replace(/\.desktop$/, "")),
  );
