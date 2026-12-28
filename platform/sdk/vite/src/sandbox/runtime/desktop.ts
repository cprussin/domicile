// The desktop as the page's packages get it: every call on it is checked
// against the package that makes it.

import type { Unit } from "../attribution";
import { usesOfAddress } from "./addresses";
import type { Ask, Check, Use } from "./check";
import { refusing } from "./check";

type AnyFunction = (...args: unknown[]) => unknown;

/** Calls that start a program, first in the argv they take first. */
const STARTS = new Set([
  "processes.launch",
  "processes.run",
  "processes.spawn",
]);

/** Calls that open the address they take first in a window. */
const OPENS = new Set([
  "apps.openLink",
  "browser.open",
  "browser.openApp",
  "browser.openPrivate",
]);

/**
 * Calls that open the app, file or command they take first. The desktop is
 * enough to make one: none names a program to start.
 */
const PICKS = new Set([
  "apps.open",
  "apps.openFile",
  "apps.runCommand",
  "apps.showInFolder",
]);

/** An address of Domicile's own pages, such as Settings. */
const OWN_PAGE = /^domicile:\/\//u;

/** Fetches the address it takes first, with the user's cookies. */
const FETCH = "browser.fetch";

/** Loads the images its second argument names, with the page's own `fetch`. */
const REGISTER = "effects.register";

/**
 * `desktop`, checked. Holding it gives a package nothing: a function read
 * from it has the grants of the package that read it, and a value, such as what
 * the user copied, reads as `undefined` for one with no desktop.
 *
 * - Handing one on, as in `onClear={domicile.downloads.clear}`, lends it.
 * - Where a call takes what to run, open or fetch, its caller needs the grant
 *   too, since the caller chooses which.
 *
 * @param origin - The page's own, whose files any package may read.
 */
export const checkedDesktop = <T extends object>(
  desktop: T,
  origin: string,
  who: () => Unit,
  ask: Ask,
): T => viewOf(desktop, "", origin, who, ask);

const viewOf = <T extends object>(
  target: T,
  path: string,
  origin: string,
  who: () => Unit,
  ask: Ask,
): T => {
  const check = refusing(ask);
  const namespaces = new WeakMap<object, object>();
  const functions = new Map<PropertyKey, Map<Unit, object>>();
  const read = (key: PropertyKey): unknown => {
    const value: unknown = Reflect.get(target, key);
    const name = `${path}${String(key)}`;
    if (typeof value === "function") {
      const reader = who();
      const byReader = functions.get(key) ?? new Map<Unit, object>();
      functions.set(key, byReader);
      const known = byReader.get(reader);
      if (known !== undefined) {
        return known;
      }
      const made = checkedCall(
        value as AnyFunction,
        target,
        name,
        origin,
        reader,
        who,
        check,
      );
      byReader.set(reader, made);
      return made;
    } else if (isNamespace(value, path)) {
      const known =
        namespaces.get(value) ?? viewOf(value, `${name}.`, origin, who, ask);
      namespaces.set(value, known);
      return known;
    } else {
      return value === undefined || ask(who(), { kind: "desktop", name })
        ? value
        : undefined;
    }
  };
  return new Proxy(target, {
    defineProperty: () => false,
    deleteProperty: () => false,
    get: (_target, key) => read(key),
    getOwnPropertyDescriptor: (_target, key) =>
      Object.hasOwn(target, key)
        ? {
            configurable: true,
            enumerable: true,
            value: read(key),
            writable: false,
          }
        : undefined,
    preventExtensions: () => false,
    set: () => false,
    setPrototypeOf: () => false,
  });
};

/** Whether `value`, read at `path`, holds calls: each of the desktop's does. */
const isNamespace = (value: unknown, path: string): value is object =>
  typeof value === "object" &&
  value !== null &&
  (path === "" ||
    Object.values(value).some((member) => typeof member === "function"));

const checkedCall = (
  call: AnyFunction,
  target: object,
  name: string,
  origin: string,
  reader: Unit,
  who: () => Unit,
  check: Check,
): AnyFunction =>
  Object.freeze((...given: unknown[]) => {
    const { args, isPick, uses } = usesOf(name, given, origin);
    const running = who();
    for (const use of uses) {
      check(reader, use);
      if (use.kind !== "desktop" || isPick) {
        check(running, use);
      }
    }
    return Reflect.apply(call, target, args);
  });

/**
 * What a call uses, and the arguments to make it with: what was checked is
 * copied first, so it is what runs.
 */
const usesOf = (
  name: string,
  given: readonly unknown[],
  origin: string,
): {
  readonly args: unknown[];
  /** Whether its caller needs the desktop too, as it chooses what opens. */
  readonly isPick: boolean;
  readonly uses: readonly Use[];
} => {
  const [first, ...rest] = given;
  if (STARTS.has(name)) {
    const argv = Array.from(first as readonly unknown[], String);
    return {
      args: [argv, ...rest],
      isPick: false,
      uses: [
        { kind: "desktop", name },
        { kind: "programs", name: argv[0] ?? "" },
      ],
    };
  } else if (OPENS.has(name)) {
    const address = String(first);
    const isOwnPage = OWN_PAGE.test(address);
    return {
      args: [address, ...rest],
      isPick: isOwnPage,
      uses: [
        { kind: "desktop", name },
        ...(isOwnPage ? [] : [{ kind: "network", name } as const]),
      ],
    };
  } else if (name === FETCH) {
    const url = String(first);
    return {
      args: [url, ...rest],
      isPick: false,
      uses: [
        { kind: "desktop", name },
        { kind: "network", name },
        { kind: "endpoint", name: url },
      ],
    };
  } else if (name === REGISTER) {
    const [effect] = rest as [{ readonly images?: object } | undefined];
    const images = Object.entries(effect?.images ?? {}).map(
      ([image, url]) => [image, usesOfAddress(url, name, origin)] as const,
    );
    const uses = images.flatMap(([, loaded]) => loaded.uses);
    return {
      args: [
        first,
        {
          ...effect,
          images: Object.fromEntries(
            images.map(([image, { href }]) => [image, href]),
          ),
        },
      ],
      isPick: uses.some(({ kind }) => kind === "desktop"),
      uses: [{ kind: "desktop", name }, ...uses],
    };
  } else {
    return {
      args: [...given],
      isPick: PICKS.has(name),
      uses: [{ kind: "desktop", name }],
    };
  }
};
