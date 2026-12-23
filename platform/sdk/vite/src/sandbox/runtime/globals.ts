// The powers taken off the window, given to each package that reads one there
// and checked against its grants.

import type { Unit } from "../attribution";
import type { GivenPower } from "../powers";
import { GIVEN_POWERS } from "../powers";
import type { Check, Use } from "./check";

type AnyFunction = (...args: unknown[]) => unknown;
type AnyClass = new (...args: unknown[]) => object;
type Powers = Readonly<Record<GivenPower, unknown>>;

/**
 * Puts each power back on the window as one that gives its reader its own. What
 * one package hands another checks both: the caller chooses the address.
 *
 * @param give - Puts a member on the window, by what reads it.
 * @param origin - The page's own, whose files any package may read.
 */
export const givePowers = (
  give: (name: string, get: () => unknown) => void,
  real: Powers,
  origin: string,
  who: () => Unit,
  check: Check,
) => {
  const known = new Map<Unit, Powers>();
  const powersOf = (unit: Unit): Powers => {
    const powers = known.get(unit) ?? powersFor(unit, real, origin, who, check);
    known.set(unit, powers);
    return powers;
  };
  for (const name of GIVEN_POWERS) {
    give(name, () => powersOf(who())[name]);
  }
};

const powersFor = (
  reader: Unit,
  real: Powers,
  origin: string,
  who: () => Unit,
  check: Check,
): Powers => {
  const need = (use: Use) => {
    check(reader, use);
    check(who(), use);
  };
  /** Checks a request, and gives the address it was checked for. */
  const checkedAddress = (address: unknown, name: string): string => {
    const { href, protocol } = new URL(String(address), origin);
    const isOwn = protocol === "data:" || href.startsWith(origin);
    if (!isOwn && ["blob:", "domicile:"].includes(protocol)) {
      // Bytes another package named, or the user's files.
      need({ kind: "desktop", name: `${name} ${href}` });
    } else if (!isOwn) {
      need({ kind: "network", name });
      need({ kind: "endpoint", name: href });
    }
    return href;
  };
  /** A class whose first argument is the address it opens. */
  const connecting = (name: "EventSource" | "WebSocket") =>
    checkedClass(real[name] as AnyClass, ([address, ...rest]) => [
      checkedAddress(address, name),
      ...rest,
    ]);
  /** A power whose uses no grant covers one by one. */
  const whole = (kind: "desktop" | "page", name: GivenPower) =>
    checkedClass(real[name] as AnyClass, (args) => {
      need({ kind, name });
      return args;
    });
  const send = real.fetch as AnyFunction;
  return {
    EventSource: connecting("EventSource"),
    fetch: async (input: unknown, init?: RequestInit): Promise<unknown> => {
      // Read once, here, so the request checked is the one sent.
      const request = new Request(input as RequestInfo, init);
      checkedAddress(request.url, "fetch");
      return await send(request);
    },
    RTCPeerConnection: whole("page", "RTCPeerConnection"),
    // The page's own policy keeps a worker to the bundle's files.
    SharedWorker: whole("desktop", "SharedWorker"),
    WebSocket: connecting("WebSocket"),
    WebTransport: whole("page", "WebTransport"),
    Worker: whole("desktop", "Worker"),
    XMLHttpRequest: whole("page", "XMLHttpRequest"),
  };
};

/** `real`, each made with what `checked` gives for the arguments. */
const checkedClass = (
  real: AnyClass,
  checked: (args: unknown[]) => unknown[],
): AnyClass =>
  new Proxy(real, {
    construct: (target, args, made) =>
      // A subclass keeps its own prototype.
      Reflect.construct(target, checked(args), made as AnyClass),
    defineProperty: () => false,
    deleteProperty: () => false,
    set: () => false,
    setPrototypeOf: () => false,
  });
