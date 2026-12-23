// Whether the user narrowed the assistant to some windows from the bar, stored
// so a reload keeps it: until they give it full control again, the desk asks
// before it comes in.

/** The storage key, versioned per the persisted-state rule. */
const KEY = "assistant-narrowed:v1";

export const storedNarrowing = (): boolean =>
  globalThis.localStorage.getItem(KEY) === "on";

export const storeNarrowing = (narrowed: boolean): void => {
  if (narrowed) {
    globalThis.localStorage.setItem(KEY, "on");
  } else {
    globalThis.localStorage.removeItem(KEY);
  }
};
