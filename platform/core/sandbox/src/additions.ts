// What an app adds to a few of the language's built-ins. Lockdown freezes them
// for the whole process, an Electron app's own code included, but some apps add
// members to them: Logseq to `Promise.prototype` and `Error.prototype`, Delta
// Chat a `toJSON` to `Error.prototype`, and the npm package `is` an `empty` to
// `Array.isArray`.
//
// They stay frozen. A proxy on each one's prototype chain, just past it,
// answers for what was added. Only the app's own code adds, and only it sees
// what was added: a compartment that could call one of the app's functions
// would run what it likes as the app. See docs/architecture/RUNTIME-SANDBOX.md.

import { addFrameless, framesOnStack } from "./bound.ts";

const { apply, defineProperty, get, has, set } = Reflect;
const { hasOwn } = Object;

/** This file, as a stack names it. */
const ADDITIONS_FILE = framesOnStack(2)[1]?.file;

/**
 * The file whose own code a trap of this file is answering: the frame just
 * past this file's. Native code that writes (`Reflect.set`, `Object.assign`)
 * has a frame, which names no file, and so does what runs a bound function or
 * a package's. `pastNative` looks past native code, for who called it.
 */
const asker = (pastNative: boolean): string | undefined => {
  let isPast = false;
  for (const { file } of framesOnStack(STACK_DEPTH)) {
    if (file === ADDITIONS_FILE) {
      isPast = true;
    } else if (isPast && !(pastNative && file === "")) {
      return file;
    }
  }
  return undefined;
};

/** Enough to reach past this file's own frames, and `framesOnStack`'s. */
const STACK_DEPTH = 10;

/**
 * `traps`, frozen, each running as whoever it is handed on by: a formatter
 * shows a proxy's handler (`showProxy`), and a trap run by the app's own code
 * acts for the app.
 */
const fixed = <T extends object>(traps: ProxyHandler<T>): ProxyHandler<T> => {
  for (const trap of Object.values(traps)) {
    addFrameless(Object.freeze(trap));
  }
  return Object.freeze(traps);
};

/** The built-ins an app may add members to, as they are before anything else runs. */
const extendable = (): object[] => [
  Array.isArray,
  Error.prototype,
  Promise.prototype,
];

/**
 * Lets the app add members to the built-ins of `extendable`, by assigning them
 * or by `Object.defineProperty`. `isApps` says whether a file is the
 * app's own, which holds whole authority. What they already have can't be
 * replaced. Runs once SES has repaired the intrinsics and before it freezes
 * them.
 */
export const keepAdditions = (isApps: (file: string) => boolean) => {
  const mayAdd = () => isApps(asker(false) ?? "");
  const added = new WeakMap<object, object>();
  for (const builtin of extendable()) {
    const parent = Object.getPrototypeOf(builtin) as object;
    // An ordinary object, so what was added keeps its getters and flags. Never
    // handed out: only the traps below, and `define`, reach it.
    const additions = Object.create(parent) as object;
    added.set(builtin, additions);
    // What the code running now sees past the built-in. The stack is read only
    // for a member that was added.
    const seen = (key: PropertyKey) =>
      hasOwn(additions, key) && isApps(asker(true) ?? "") ? additions : parent;
    Object.setPrototypeOf(
      builtin,
      // Every write but `set`'s meets the target, which is frozen.
      new Proxy(
        Object.freeze(Object.create(parent) as object),
        fixed({
          get: (_target, key, receiver) => get(seen(key), key, receiver),
          has: (_target, key) => has(seen(key), key),
          set: (_target, key, value, receiver) =>
            receiver === builtin
              ? mayAdd() &&
                defineProperty(additions, key, {
                  configurable: true,
                  enumerable: true,
                  value,
                  writable: true,
                })
              : // A member of a promise's or an error's own.
                set(seen(key), key, value, receiver),
        }),
      ),
    );
  }
  const lookUp = added.get.bind(added);
  // A proxy, so it still reads as native code (lodash checks), as it does to
  // `isFrameless`: bound or handed on, it runs as who did that. As a proxy's
  // trap it would run with no frame, seeming the app's as the app reads that
  // proxy, but its `this` is then the trap's handler: never undefined, and
  // `Object` only for a handler whose `defineProperty` trap this is, which
  // gets what the app itself defines.
  const defineAdditions = new Proxy(
    Object.defineProperty,
    fixed({
      apply: (define, thisArg, args) => {
        const [target, key, descriptor] = args as [
          object,
          PropertyKey,
          PropertyDescriptor,
        ];
        const additions = lookUp(target);
        if (
          additions === undefined ||
          hasOwn(target, key) ||
          (thisArg !== Object && thisArg !== undefined) ||
          !mayAdd()
        ) {
          return apply(define, thisArg, args) as unknown;
        } else {
          apply(define, thisArg, [additions, key, descriptor]);
          return target;
        }
      },
    }),
  );
  Object.defineProperty = defineAdditions;
};
