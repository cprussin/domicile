// The config's `theme.icon_theme`, read from the compositor's Settings portal
// backend: `org.gnome.desktop.interface`'s `icon-theme`, which applications
// read too. See `docs/SHELL-CONFIG.md`.

import type { Option, Result } from "@cprussin/option-result";
import { None, Ok, Some } from "@cprussin/option-result";
import { z } from "zod";
import type { Dbus } from "./desktop/dbus";
import type { PortalSettingsDesktop, SettingChange } from "./portal-settings";
import { readPortalNamespace, watchPortalSettings } from "./portal-settings";
import type { SystemError } from "./system";

const INTERFACE = "org.gnome.desktop.interface";
const ICON_THEME = "icon-theme";

/** The calls this module makes. */
export type IconThemeDesktop = PortalSettingsDesktop;

/**
 * The icon theme's directory name, such as `Papirus-Dark`, or `None` where
 * the config sets none and shells use `hicolor`.
 */
export const readIconTheme = async (domicile: {
  readonly dbus: Pick<Dbus, "call">;
}): Promise<Result<Option<string>, SystemError>> =>
  (await readPortalNamespace(domicile, INTERFACE)).map(({ body }) => {
    const theme = readAllSchema.parse(body)[0][INTERFACE]?.[ICON_THEME];
    return theme === undefined ? None() : Some(theme);
  });

/**
 * Calls `listener` with the icon theme now and after each change to it, until
 * the returned function is called. A watch the desktop refuses is reported as
 * an `Err`, and the theme is still read once.
 */
export const watchIconTheme = (
  domicile: IconThemeDesktop,
  listener: (theme: Result<Option<string>, SystemError>) => void,
): (() => void) =>
  watchPortalSettings(
    domicile,
    "the icon theme",
    () => readIconTheme(domicile),
    iconThemeChange,
    listener,
  );

/** What a `SettingChanged` makes of the icon theme. */
const iconThemeChange: SettingChange<Option<string>> = (
  namespace,
  key,
  value,
) =>
  namespace === INTERFACE && key === ICON_THEME
    ? Some(changedTo(value))
    : None();

/** The icon theme a `SettingChanged` names. */
const changedTo = (
  value: unknown,
): Promise<Result<Option<string>, SystemError>> =>
  Promise.resolve(Ok(Some(z.string().parse(value))));

/** `ReadAll`'s `a{sa{sv}}`, keeping only the icon theme. */
const readAllSchema = z.tuple([
  z.record(
    z.string(),
    z.object({
      [ICON_THEME]: z
        .object({ value: z.string() })
        .transform(({ value }) => value)
        .optional(),
    }),
  ),
]);
