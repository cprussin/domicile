// Takes from the page's window what reaches past the page, and fixes the rest
// so no package can change it for another.

import type { Unit } from "../attribution";
import type { GivenPower } from "../powers";
import {
  GIVEN_POWERS,
  OPEN_NAVIGATOR,
  REMOVED_POWERS,
  TREE_POWERS,
} from "../powers";
import type { Ask } from "./check";
import { refusing } from "./check";
import {
  defineOnWindow,
  hideFrameWindows,
  removeFromWindow,
  windowMembers,
} from "./host-window";
import { classPrototype, replaceGetter, replaceMethod } from "./replace";

/**
 * Takes the powers off the window, those of a frame's window with them, and
 * returns those packages get checked.
 */
export const takePowers = (): Readonly<Record<GivenPower, unknown>> => {
  const members = new Map(windowMembers());
  const taken = Object.fromEntries(
    GIVEN_POWERS.map((name) => [name, members.get(name)?.value]),
  ) as Record<GivenPower, unknown>;
  for (const power of Object.values(taken)) {
    const shared = classPrototype(power);
    if (shared !== undefined) {
      // One made leads back to its class.
      Object.defineProperty(shared, "constructor", { value: undefined });
    }
  }
  for (const name of [...GIVEN_POWERS, ...REMOVED_POWERS]) {
    if (!removeFromWindow(name)) {
      throw new Error(`domicile-sandbox: the page keeps ${name}`);
    }
  }
  hideFrameWindows();
  return taken;
};

/** Puts a member on the window, by what reads it. */
export const giveOnWindow = (name: string, get: () => unknown) => {
  defineOnWindow(name, { configurable: true, enumerable: true, get });
};

/**
 * Keeps what the shell stored, and what asks the user, from dependencies. Each
 * reads as `undefined`, as where the engine has none, so a package that looks
 * for one before it uses it goes on without.
 */
export const keepFromDependencies = (who: () => Unit, ask: Ask) => {
  const check = refusing(ask);
  const members = new Map(windowMembers());
  for (const name of TREE_POWERS) {
    const found = members.get(name);
    if (found !== undefined) {
      giveOnWindow(name, () => {
        if (!ask(who(), { kind: "desktop", name })) {
          return undefined;
        } else if (found.get === undefined) {
          return found.value;
        } else {
          // The window is what the engine reads one of without a `this`.
          return Reflect.apply(found.get, undefined, []);
        }
      });
    }
  }
  for (const [name, found] of Object.entries(
    Object.getOwnPropertyDescriptors(Navigator.prototype),
  )) {
    if (!OPEN_NAVIGATOR.has(name) && found.value !== Navigator) {
      const use = { kind: "desktop", name: `navigator.${name}` } as const;
      if (found.get === undefined) {
        replaceMethod(Navigator, name, (args) => {
          check(who(), use);
          return args;
        });
      } else {
        replaceGetter(Navigator, name, () => ask(who(), use));
      }
    }
  }
};

/**
 * Freezes each class the window names, with its prototype, and fixes the
 * window's own members, so no package's code runs in another's calls.
 */
export const freezePage = () => {
  for (const [name, found] of windowMembers()) {
    if (found.configurable === true) {
      if (typeof found.value === "function") {
        Object.freeze(found.value);
        Object.freeze(classPrototype(found.value));
      }
      defineOnWindow(
        name,
        found.get === undefined
          ? { configurable: false, writable: false }
          : { configurable: false },
      );
    }
  }
};
