// What an app adds to a few of the language's built-ins. Lockdown freezes them
// for the whole process, an Electron app's own code included, but some apps add
// members to them: Logseq to `Promise.prototype` and `Error.prototype`, Delta
// Chat a `toJSON` to `Error.prototype`, and the npm package `is` an `empty` to
// `Array.isArray`. Netron adds to `BigInt.prototype` and `DataView.prototype`,
// and transit-js (Logseq) numbers `Date`, `Error` and `Uint8Array`.
//
// They stay frozen. A proxy on each one's prototype chain, just past it,
// answers for what was added. Only the app's own code adds, and only it sees
// what was added: a compartment that could call one of the app's functions
// would run what it likes as the app. See docs/architecture/RUNTIME-SANDBOX.md.

import { addFrameless, framesOnStack } from "./bound.ts";

/** What `instanceof` runs for a constructor with none of its own. */
const hasInstance = Object[Symbol.hasInstance];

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
  for (const { awaits, file } of framesOnStack(STACK_DEPTH)) {
    if (file === ADDITIONS_FILE) {
      isPast = true;
    } else if (awaits) {
      // It waits for what runs, and isn't running.
      return undefined;
    } else if (isPast && !(pastNative && file === "")) {
      return file;
    }
  }
  return undefined;
};

/** Enough to reach past this file's own frames, and `framesOnStack`'s. */
const STACK_DEPTH = 10;

/**
 * A proxy's traps, frozen: a formatter shows a package the handler
 * (`showProxy`), and one that could change it would answer for the app.
 * `bound.ts`'s `fixedTraps` would put a frame of its own between a trap and
 * its caller, whom `asker` looks for.
 */
const frozenTraps = <T extends object>(
  traps: ProxyHandler<T>,
): ProxyHandler<T> => {
  for (const trap of Object.values(traps)) {
    addFrameless(Object.freeze(trap));
  }
  return Object.freeze(traps);
};

/**
 * The built-ins an app may add members to, as they are before anything else
 * runs. Never `Array.prototype`: V8 reads every array slower once a proxy is
 * past it.
 */
const extendable = (): object[] => [
  Array.isArray,
  BigInt.prototype,
  DataView.prototype,
  Error.prototype,
  Promise.prototype,
];

const { isPrototypeOf: inheritsFrom } = Object.prototype;

/** Whether `value` inherits from `builtin`. */
const isOn = (builtin: object, value: unknown) =>
  apply(inheritsFrom, builtin, [value]);

/**
 * The last constructor `builtin`, one itself, inherits from, past which its
 * proxy goes: %TypedArray% for `Buffer` and `Uint8Array`, so what each inherits
 * from is as it was, and `slice` finds its species first. Else `builtin`.
 */
const endOf = (builtin: object): object => {
  const parent = Object.getPrototypeOf(builtin) as object;
  return hasOwn(parent, "prototype") ? endOf(parent) : builtin;
};

/**
 * Lets the app add members to `constructors` and the built-ins of
 * `extendable`, by assigning them or by `Object.defineProperty`. `isApps`
 * says whether a file is the app's own, which holds whole authority. What
 * they already have can't be replaced. Runs once SES has repaired the intrinsics and before it freezes
 * them.
 */
export const keepAdditions = (
  constructors: readonly object[],
  isApps: (file: string) => boolean,
) => {
  const mayAdd = () => isApps(asker(false) ?? "");
  const added = new WeakMap<object, object>();
  /** The built-ins each proxy answers for: byte arrays' constructors share one. */
  const byEnd = new Map<object, object[]>();
  for (const builtin of [...constructors, ...extendable()]) {
    const end = endOf(builtin);
    byEnd.set(end, [...(byEnd.get(end) ?? []), builtin]);
    // An ordinary object, so what was added keeps its getters and flags. Never
    // handed out: only the traps below, and `define`, reach it.
    added.set(builtin, Object.create(Object.getPrototypeOf(end)) as object);
    if (constructors.includes(builtin)) {
      // Its own, so `instanceof` doesn't ask the proxy.
      defineProperty(builtin, Symbol.hasInstance, { value: hasInstance });
    }
  }
  for (const [end, builtins] of byEnd) {
    const parent = Object.getPrototypeOf(end) as object;
    // What the code running now sees past the built-ins of `among`. The stack
    // is read only for a member that was added.
    const seen = (key: PropertyKey, among: readonly object[]) => {
      const additions = among
        .map((builtin) => added.get(builtin))
        .find((each) => each !== undefined && hasOwn(each, key));
      return additions !== undefined && isApps(asker(true) ?? "")
        ? additions
        : parent;
    };
    /** Those of `builtins` that `receiver` is, or inherits from, nearest first. */
    const inherited = (receiver: unknown) =>
      builtins.length === 1
        ? builtins
        : builtins
            .filter((each) => each === receiver || isOn(each, receiver))
            .sort((one, other) => (isOn(other, one) ? -1 : 1));
    Object.setPrototypeOf(
      end,
      // Every write but `set`'s meets the target, which is frozen.
      new Proxy(
        Object.freeze(Object.create(parent) as object),
        frozenTraps({
          get: (_target, key, receiver) =>
            get(seen(key, inherited(receiver)), key, receiver),
          has: (_target, key) => has(seen(key, builtins), key),
          set: (_target, key, value, receiver) => {
            const additions = builtins.includes(receiver as object)
              ? added.get(receiver as object)
              : undefined;
            return additions === undefined
              ? // A member of a promise's or an error's own.
                set(seen(key, inherited(receiver)), key, value, receiver)
              : mayAdd() &&
                  defineProperty(additions, key, {
                    configurable: true,
                    enumerable: true,
                    value,
                    writable: true,
                  });
          },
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
    frozenTraps({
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
  Object.getOwnPropertyDescriptor = describeMethods(mayAdd);
};

/**
 * `Object.getOwnPropertyDescriptor`, that tells the app a member lockdown made
 * an accessor, so objects made from it may have their own, is the value it was.
 * Apps copy such a descriptor with a value of their own, which an accessor
 * can't have: mimic-fn does `Function.prototype.toString`, in electron-store.
 */
const describeMethods = (isApps: () => boolean) =>
  new Proxy(
    Object.getOwnPropertyDescriptor,
    frozenTraps({
      apply: (describe, thisArg, args) => {
        const found = apply(describe, thisArg, args) as
          | PropertyDescriptor
          | undefined;
        const { get: getter } = found ?? {};
        if (
          found === undefined ||
          getter === undefined ||
          !hasOwn(getter, "originalValue") ||
          // As a proxy's trap it must answer what its target has.
          (thisArg !== Object && thisArg !== undefined) ||
          !isApps()
        ) {
          return found;
        } else {
          const { configurable, enumerable } = found;
          const { originalValue: value } = getter as {
            originalValue?: unknown;
          };
          return { configurable, enumerable, value, writable: true };
        }
      },
    }),
  );
