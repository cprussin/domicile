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
import type { Check } from "./check";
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

/** Keeps what the shell stored, and what asks the user, from dependencies. */
export const keepFromDependencies = (who: () => Unit, check: Check) => {
  const members = new Map(windowMembers());
  for (const name of TREE_POWERS) {
    const found = members.get(name);
    if (found !== undefined) {
      giveOnWindow(name, () => {
        check(who(), { kind: "desktop", name });
        // The window is what the engine reads one of without a `this`.
        return found.get === undefined
          ? found.value
          : Reflect.apply(found.get, undefined, []);
      });
    }
  }
  for (const [name, found] of Object.entries(
    Object.getOwnPropertyDescriptors(Navigator.prototype),
  )) {
    if (!OPEN_NAVIGATOR.has(name) && found.value !== Navigator) {
      const need = () => {
        check(who(), { kind: "desktop", name: `navigator.${name}` });
      };
      if (found.get === undefined) {
        replaceMethod(Navigator, name, (args) => {
          need();
          return args;
        });
      } else {
        replaceGetter(Navigator, name, need);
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
