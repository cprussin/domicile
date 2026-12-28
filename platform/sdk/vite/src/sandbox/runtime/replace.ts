// Puts checked members in place of the page's own.

type AnyFunction = (...args: unknown[]) => unknown;

/** A class of the page's. */
export type PageClass = { readonly name: string; readonly prototype: object };

/** What the instances of `value` share, if it is a class. */
export const classPrototype = (value: unknown): object | undefined => {
  const shared: unknown = (value as PageClass).prototype;
  return typeof shared === "object" && shared !== null ? shared : undefined;
};

/** Has the method `name` run with what `checked` gives for its arguments. */
export const replaceMethod = (
  owner: PageClass,
  name: string,
  checked: (args: unknown[], self: unknown) => unknown[],
) => {
  replaceFunction(owner.prototype, name, checked);
};

/** As {@link replaceMethod}, for one of the class itself. */
export const replaceStatic = (
  owner: PageClass,
  name: string,
  checked: (args: unknown[], self: unknown) => unknown[],
) => {
  replaceFunction(owner, name, checked);
};

const replaceFunction = (
  holder: object,
  name: string,
  checked: (args: unknown[], self: unknown) => unknown[],
) => {
  const real = Object.getOwnPropertyDescriptor(holder, name)?.value as
    | AnyFunction
    | undefined;
  if (typeof real !== "function") {
    throw new Error(`domicile-sandbox: the page has no ${name}`);
  }
  Object.defineProperty(holder, name, {
    value: {
      [name](...args: unknown[]): unknown {
        return Reflect.apply(real, this, checked(args, this));
      },
    }[name],
  });
};

/** Has the accessor `name` set to what `checked` gives for the value. */
export const replaceSetter = (
  owner: PageClass,
  name: string,
  checked: (value: unknown, self: unknown) => unknown,
) => {
  const set = memberOf(owner, name)?.set;
  if (set === undefined) {
    throw new Error(`domicile-sandbox: the page has no ${name} to set`);
  }
  replaceMember(owner, name, {
    set(this: unknown, value: unknown) {
      Reflect.apply(set, this, [checked(value, this)]);
    },
  });
};

/** Has the accessor `name` read as `undefined` where `isAllowed` says no. */
export const replaceGetter = (
  owner: PageClass,
  name: string,
  isAllowed: () => boolean,
) => {
  const get = memberOf(owner, name)?.get;
  if (get === undefined) {
    throw new Error(`domicile-sandbox: the page has no ${name} to read`);
  }
  replaceMember(owner, name, {
    get(this: unknown) {
      return isAllowed() ? Reflect.apply(get, this, []) : undefined;
    },
  });
};

/** Has the member `name` read as `value`, whatever it was. */
export const replaceWith = (owner: PageClass, name: string, value: unknown) => {
  replaceMember(owner, name, { get: () => value });
};

/** The names of the members `owner`'s instances share. */
export const memberNames = (owner: PageClass): readonly string[] =>
  Object.getOwnPropertyNames(owner.prototype);

/** What kind of member `name` is. */
export const kindOf = (
  owner: PageClass,
  name: string,
): "method" | "read-only" | "settable" => {
  const found = memberOf(owner, name);
  if (typeof found?.value === "function") {
    return "method";
  } else {
    return found?.set === undefined ? "read-only" : "settable";
  }
};

/** The member `name` that `owner`'s instances share. */
const memberOf = (owner: PageClass, name: string) =>
  Object.getOwnPropertyDescriptor(owner.prototype, name);

const replaceMember = (
  owner: PageClass,
  name: string,
  descriptor: PropertyDescriptor & ThisType<unknown>,
) => {
  Object.defineProperty(owner.prototype, name, descriptor);
};
