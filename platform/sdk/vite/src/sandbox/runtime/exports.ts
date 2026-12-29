// What a CommonJS module exports, which every package that imports it shares.
// Once the module has run, only its own package's code changes them. See
// docs/architecture/RUNTIME-SANDBOX.md#what-a-module-exports.

import type { Unit } from "../attribution";

/** Whose exports they are, and who is making a write to them. */
type Keeping = {
  /** The package of the module that made them. */
  readonly owner: Unit;
  /** The unit whose own code writes. */
  readonly writer: () => Unit;
};

/**
 * Fixes what a module exports, but for the changes `owner`, its package, makes.
 *
 * The object stays the one the module made, so there is no other to reach past
 * a check: a package hands its own out (`dayjs.extend`).
 *
 * @param owner - `undefined` for a module no package is known to own.
 */
export const keepExports = (
  exports: unknown,
  owner: Unit | undefined,
  writer: () => Unit,
) => {
  if (owner !== undefined && hasMembers(exports)) {
    const keeping = { owner, writer };
    for (const key of Reflect.ownKeys(exports)) {
      keepMember(exports, key, keeping);
    }
    const parent: unknown = Object.getPrototypeOf(exports);
    // A class that extends another calls it by way of its prototype.
    if (typeof exports === "function" && parent === Function.prototype) {
      Object.setPrototypeOf(exports, membersAdded(exports, parent, keeping));
    }
  }
  Object.freeze(exports);
};

/**
 * Whether `exports` has members to keep: a list's are its values, and those of
 * one that takes no more are fixed already.
 */
const hasMembers = (exports: unknown): exports is object =>
  (typeof exports === "function" ||
    (typeof exports === "object" && exports !== null)) &&
  Object.isExtensible(exports) &&
  !Array.isArray(exports) &&
  !ArrayBuffer.isView(exports);

/** What a member holds, by what a change to it could have others run. */
type Kind = "fixed" | "list" | "plain";

/**
 * The kind of `value`, or `undefined` for one that holds nothing yet. An object
 * is fixed as a function is, since its members may be functions.
 */
const kindOf = (value: unknown): Kind | undefined => {
  if (value === undefined || value === null) {
    return undefined;
  } else if (Array.isArray(value)) {
    return "list";
  } else {
    return typeof value === "object" || typeof value === "function"
      ? "fixed"
      : "plain";
  }
};

/**
 * Names that the language, or code a bundler wrote, looks for on any object and
 * acts on.
 */
const LOOKED_FOR: ReadonlySet<PropertyKey> = new Set([
  "__esModule",
  "default",
  "then",
  "toJSON",
]);

/** What a member holds, and the kind of the first value it held. */
type Held = { readonly kind: Kind | undefined; readonly now: unknown };

/**
 * Whether the code writing may give the member `key`, which holds `held`,
 * `value`. Only one of the same kind: a package that sets what it's told to
 * (`_.set`) would put another's function where others call its own.
 */
const mayChange = (
  key: PropertyKey,
  { kind, now }: Held,
  value: unknown,
  { owner, writer }: Keeping,
): boolean => {
  const given = kindOf(value);
  const isSameKind =
    typeof key === "string" &&
    !LOOKED_FOR.has(key) &&
    kind !== "fixed" &&
    (kind === undefined || given === undefined || given === kind);
  return (isSameKind || Object.is(value, now)) && writer() === owner;
};

/** Has a write to the member `key` that {@link mayChange} refuses throw. */
const keepMember = (exports: object, key: PropertyKey, keeping: Keeping) => {
  const found = Object.getOwnPropertyDescriptor(exports, key);
  if (found?.configurable === true && found.writable === true) {
    let now: unknown = found.value;
    let kind = kindOf(now);
    Object.defineProperty(exports, key, {
      get: () => now,
      set(this: object, value: unknown) {
        if (this !== exports) {
          // What inherits from the exports, as a class made from an exported
          // one, gets a member of its own.
          Object.defineProperty(this, key, {
            configurable: true,
            enumerable: true,
            value,
            writable: true,
          });
        } else if (mayChange(key, { kind, now }, value, keeping)) {
          now = value;
          kind ??= kindOf(value);
        } else {
          throw new TypeError(
            `domicile-sandbox: refused: ${keeping.writer().name} changes ${String(key)}, which ${keeping.owner.name} exports`,
          );
        }
      },
    });
  }
};

/**
 * What goes past an exported function on its prototype chain, and answers for
 * the members its package adds: the function itself is frozen.
 */
const membersAdded = (
  exports: object,
  parent: object,
  keeping: Keeping,
): object => {
  const kinds = new Map<PropertyKey, Kind | undefined>();
  // The object inside is never handed out: only `set` writes to it.
  return new Proxy(Object.create(parent) as object, {
    defineProperty: () => false,
    deleteProperty: () => false,
    preventExtensions: () => false,
    set: (added, key, value, receiver) => {
      if (receiver === exports) {
        const now: unknown = Reflect.get(added, key);
        const kind = kinds.get(key) ?? kindOf(now);
        const isSet = mayChange(key, { kind, now }, value, keeping);
        if (isSet) {
          kinds.set(key, kind ?? kindOf(value));
          Reflect.defineProperty(added, key, {
            configurable: true,
            enumerable: true,
            value,
            writable: true,
          });
        }
        return isSet;
      } else {
        return Reflect.set(added, key, value, receiver);
      }
    },
    setPrototypeOf: () => false,
  });
};
