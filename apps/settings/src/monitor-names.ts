// What Settings calls a monitor, from the names a profile can match it by.

import type { Monitor } from "./host";

/** The connectors a laptop's own screen is on. */
const BUILT_IN = /^(?:eDP|LVDS|DSI)-/u;

/** A panel's maker, model and serial number. */
const PANEL = /^\S+ (?<model>.+) \S+$/u;

/**
 * What to call the monitor a profile names `display`: "Built-in screen" for a
 * laptop's own, else a panel's model without its maker's code and serial
 * number, else the name as it is.
 */
export const calledBy = (
  display: string,
  monitors: readonly Monitor[],
): string => {
  const names = monitors.find((monitor) => monitor.names.includes(display))
    ?.names ?? [display];
  return names.some((name) => BUILT_IN.test(name))
    ? "Built-in screen"
    : (names
        .map((name) => PANEL.exec(name)?.groups?.model)
        .find((model) => model !== undefined) ?? display);
};

/**
 * The name to write a monitor in a profile by: its panel's, which stays the
 * same on any port, or else its first. Two of a model with no serial number
 * share a panel's name, and a profile can't name both by it.
 */
export const profileName = (
  { names }: Monitor,
  monitors: readonly Monitor[],
): string =>
  names.find(
    (name) =>
      PANEL.test(name) &&
      monitors.filter((monitor) => monitor.names.includes(name)).length === 1,
  ) ??
  names[0] ??
  "";
