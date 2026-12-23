// Whether a unit may make a use, by its grants.

import type { Unit } from "../attribution";

/** What a package's code does that its policy must grant. */
export type Use =
  | { readonly kind: "programs"; readonly name: string }
  | { readonly kind: "network"; readonly name: string }
  | { readonly kind: "endpoint"; readonly name: string }
  /** The desktop, a page of the browser, or the user's files. */
  | { readonly kind: "desktop"; readonly name: string }
  /** A page power no policy lists: a worker, a peer connection, a window. */
  | { readonly kind: "page"; readonly name: string };

/** Any name, in a policy. */
const ANY = "{}";

export const allows = (unit: Unit, use: Use): boolean => {
  if (unit.unlimited) {
    return true;
  }
  switch (use.kind) {
    case "programs": {
      return unit.programs.includes(use.name) || unit.programs.includes(ANY);
    }
    case "network": {
      return unit.network;
    }
    case "endpoint": {
      // A dependency's policy names no address: the page's own
      // Content-Security-Policy bounds what one with the network reaches.
      return (
        unit.network &&
        (unit.dependency ||
          unit.endpoints.some((endpoint) => isAt(endpoint, use.name)))
      );
    }
    // The desktop is what a shell is for, so every package of the tree has
    // it, and no dependency does.
    case "desktop": {
      return !unit.dependency;
    }
    case "page": {
      return false;
    }
  }
};

/**
 * Whether `url` is `endpoint`, its query and fragment aside. A `{}` in the
 * endpoint is part of one host label, or of one path segment.
 */
const isAt = (endpoint: string, url: string): boolean => {
  const { host, password, pathname, protocol, username } = new URL(url);
  const slash = endpoint.indexOf("/", endpoint.indexOf("//") + 2);
  const start = slash === -1 ? endpoint.length : slash;
  const pattern = [
    patternOf(endpoint.slice(0, start), "[a-z0-9-]*"),
    patternOf(endpoint.slice(start), "[^/?#]*"),
  ].join("");
  return (
    username === "" &&
    password === "" &&
    new RegExp(`^${pattern}/?$`, "u").test(`${protocol}//${host}${pathname}`)
  );
};

/** `text` as a pattern that `any` fills each `{}` of. */
const patternOf = (text: string, any: string): string =>
  text
    .split(ANY)
    .map((piece) => piece.replace(/[\\^$.*+?()[\]{}|/]/gu, "\\$&"))
    .join(any);

/** Refuses or allows a use, and says so once when it refuses. */
export type Check = (unit: Unit, use: Use) => void;

/**
 * A check that throws where the use is made, after telling `report`, once for
 * each unit and use.
 */
export const refusing = (report: (line: string) => void): Check => {
  const told = new Set<string>();
  return (unit, use) => {
    if (!allows(unit, use)) {
      const line = `domicile-sandbox: refused: ${unit.name} uses ${use.kind} ${use.name}`;
      if (!told.has(line)) {
        told.add(line);
        report(line);
      }
      throw new Error(line);
    }
  };
};
