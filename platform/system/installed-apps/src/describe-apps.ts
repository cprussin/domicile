// Applications named and drawn by their desktop entries, for a shell to show
// who asks for something.

import type { Option } from "@cprussin/option-result";
import { Err, None, Ok, Result } from "@cprussin/option-result";
import { readIconTheme } from "@domicile-desktop/sdk/icon-theme";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import { appIcons } from "./app-icons";
import type { AppsDesktop } from "./apps-desktop";

/** An application, as its desktop entry describes it. */
export type DescribedApp = {
  /** Its desktop file ID without `.desktop`, as portals and windows name it. */
  id: string;
  /** Its entry's `Name`, or `id` made readable when it has no entry. */
  name: string;
  /** A `data:` URL, or `undefined` for none. */
  icon: string | undefined;
};

/**
 * Each of `ids`, in order, named and drawn by its installed desktop entry, as
 * `domicile.apps.names` finds it, with its icon from the config's icon theme.
 * A shell that may not read the theme (`icon-theme`) gets `hicolor`'s.
 */
export const describeApps = async (
  domicile: Pick<AppsDesktop, "apps" | "dbus">,
  ids: readonly string[],
): Promise<Result<DescribedApp[], SystemError>> => {
  const [names, theme] = await Promise.all([
    domicile.apps.names(ids),
    readIconTheme(domicile).then(orHicolor),
  ]);
  return names.andThenAsync((named) =>
    theme.andThenAsync(async (themed) => {
      const icons = appIcons(domicile, ["apps"], {
        theme: themed.match({ None: () => undefined, Some: (name) => name }),
      });
      return Result.collect(
        await Promise.all(
          named.map(async ({ icon, id, name }) =>
            (await icons(icon)).map((url: Option<string>) => ({
              icon: url.match({
                None: () => undefined,
                Some: (found) => found,
              }),
              id,
              name,
            })),
          ),
        ),
      );
    }),
  );
};

/** No theme in place of one the shell may not read. */
const orHicolor = (
  theme: Result<Option<string>, SystemError>,
): Result<Option<string>, SystemError> =>
  theme.match<Result<Option<string>, SystemError>>({
    Err: (error) =>
      error.kind === SystemErrorKind.PermissionDenied ? Ok(None()) : Err(error),
    Ok: (found) => Ok(found),
  });
