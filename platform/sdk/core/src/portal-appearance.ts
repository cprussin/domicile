// The config's `theme.accent_color`, `contrast` and `reduced_motion`, read
// from the compositor's Settings portal backend:
// `org.freedesktop.appearance`'s `accent-color`, `contrast` and
// `reduced-motion`, the keys GTK, Qt and Electron read through the portal.
// An app module hears no desktop events, so it follows the appearance here.
// A shell has `domicile.appearance`. See docs/SHELL-DESKTOP-EVENTS.md.

import type { Result } from "@cprussin/option-result";
import { None, Some } from "@cprussin/option-result";
import { z } from "zod";
import type { Appearance } from "./desktop/appearance";
import type { Dbus } from "./desktop/dbus";
import type { PortalSettingsDesktop } from "./portal-settings";
import { readPortalNamespace, watchPortalSettings } from "./portal-settings";
import type { SystemError } from "./system";

const NAMESPACE = "org.freedesktop.appearance";

/** The keys of {@link NAMESPACE} an {@link Appearance} is read from. */
const KEYS: ReadonlySet<string> = new Set([
  "accent-color",
  "contrast",
  "reduced-motion",
]);

/** The calls this module makes. */
export type PortalAppearanceDesktop = PortalSettingsDesktop;

/** The appearance the config asks for now. */
export const readPortalAppearance = async (domicile: {
  readonly dbus: Pick<Dbus, "call">;
}): Promise<Result<Appearance, SystemError>> =>
  (await readPortalNamespace(domicile, NAMESPACE)).map(({ body }) =>
    readAllSchema.parse(body),
  );

/**
 * Calls `listener` with the appearance now and after each change to it, until
 * the returned function is called. Each change reads every key again. A watch
 * the desktop refuses is reported as an `Err`, and the appearance is still
 * read once.
 */
export const watchPortalAppearance = (
  domicile: PortalAppearanceDesktop,
  listener: (appearance: Result<Appearance, SystemError>) => void,
): (() => void) =>
  watchPortalSettings(
    domicile,
    "the appearance",
    () => readPortalAppearance(domicile),
    (namespace, key) =>
      namespace === NAMESPACE && KEYS.has(key)
        ? Some(readPortalAppearance(domicile))
        : None(),
    listener,
  );

/**
 * `#rrggbb`, or `undefined` where a channel is outside 0 to 1, the portal
 * spec's "no accent".
 */
const accentOf = (channels: readonly number[]): string | undefined =>
  channels.some(outsideUnit) ? undefined : `#${channels.map(hexByte).join("")}`;

const outsideUnit = (channel: number): boolean => channel < 0 || channel > 1;

/** A channel from 0 to 1 as two hex digits. */
const hexByte = (channel: number): string =>
  Math.round(channel * 255)
    .toString(16)
    .padStart(2, "0");

/** 0 or 1, as `contrast` and `reduced-motion` are. */
const flagSchema = z.union([z.literal(0), z.literal(1)]);

/** `ReadAll`'s `a{sa{sv}}` for {@link NAMESPACE}. Domicile serves every key. */
const readAllSchema = z
  .tuple([
    z.object({
      [NAMESPACE]: z.object({
        "accent-color": z.object({
          value: z.tuple([z.number(), z.number(), z.number()]),
        }),
        contrast: z.object({ value: flagSchema }),
        "reduced-motion": z.object({ value: flagSchema }),
      }),
    }),
  ])
  .transform(
    ([read]): Appearance => ({
      accentColor: accentOf(read[NAMESPACE]["accent-color"].value),
      highContrast: read[NAMESPACE].contrast.value === 1,
      reducedMotion: read[NAMESPACE]["reduced-motion"].value === 1,
    }),
  );
