// The page sandbox's one hand-off of host power: the page's own window and
// errors, read and changed before any package runs, and its frames' windows,
// hidden. The security gate lets no other file of this package hand host power
// on, and lets only window.ts and who.ts import this one.

/** The engine's own class, held before lockdown puts another in its place. */
export const EngineError = Error;

/** Each member the window has itself, by name. */
export const windowMembers = (): readonly (readonly [
  string,
  PropertyDescriptor,
])[] => Object.entries(Object.getOwnPropertyDescriptors(globalThis));

export const defineOnWindow = (
  name: string,
  descriptor: PropertyDescriptor,
) => {
  Object.defineProperty(globalThis, name, descriptor);
};

/** Takes `name` off the window, and says whether it's gone. */
export const removeFromWindow = (name: string): boolean =>
  Reflect.deleteProperty(globalThis, name);

/** Hides the window of a frame a package drew, which has every power. */
export const hideFrameWindows = () => {
  for (const owner of [
    HTMLFrameElement,
    HTMLIFrameElement,
    HTMLObjectElement,
  ]) {
    Object.defineProperty(owner.prototype, "contentWindow", {
      get: () => null,
    });
  }
};
