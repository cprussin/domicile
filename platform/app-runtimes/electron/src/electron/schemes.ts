// The stand-in for Electron's `protocol.registerSchemesAsPrivileged`: the
// engine registers the app's own schemes as it runs. See "Requests" in
// docs/architecture/ELECTRON-APPS.md.

import type { EngineRequest } from "../engine.ts";
import type { CustomScheme } from "./protocol.ts";

/** What the engine is asked to register. */
type RegisterSchemes = Extract<EngineRequest, { type: "register_schemes" }>;

/**
 * The privileges the engine grants, by Electron's names. Electron's
 * `stream` and `codeCache` aren't granted yet, so the engine isn't asked for
 * them.
 */
const GRANTED = [
  "standard",
  "secure",
  "bypassCSP",
  "corsEnabled",
  "supportFetchAPI",
  "allowServiceWorkers",
] as const;

/**
 * Schemes Chromium or the whole desk already has, which an app may name but
 * whose privileges aren't one app's to change.
 */
const SHARED = new Set(["file", "http", "https", "mailto", "tel"]);

/**
 * Schemes the engine or the web gives a meaning, which no app may register.
 * Matches `IsElectronHandleableScheme` in
 * components/domicile/common/electron_schemes.cc.
 */
const RESERVED = new Set([
  "about",
  "blob",
  "chrome",
  "chrome-error",
  "chrome-extension",
  "chrome-native",
  "chrome-search",
  "chrome-untrusted",
  "data",
  "devtools",
  "domicile",
  "filesystem",
  "googlechrome",
  "intent",
  "isolated-app",
  "javascript",
  "view-source",
  "ws",
  "wss",
]);

/** Whether the engine can register `scheme` for an app. */
const registrable = (scheme: string) =>
  /^[a-z][a-z0-9+.-]*$/.test(scheme) && !RESERVED.has(scheme);

/** The privileges the engine grants that `scheme` asks for. */
const asked = (scheme: CustomScheme): string[] =>
  GRANTED.filter((privilege) => scheme.privileges?.[privilege] === true);

/**
 * Electron's `protocol.registerSchemesAsPrivileged`. The engine registers the
 * schemes before it reads what the app asks of it next, so the app's pages
 * always find them. A scheme no app may register gives up on the app through
 * `refuse`.
 */
export const createSchemeRegistration =
  ({
    refuse,
    send,
  }: {
    readonly refuse: (why: string) => never;
    readonly send: (request: RegisterSchemes) => void;
  }) =>
  (schemes: CustomScheme[]): void => {
    const own = schemes.filter(({ scheme }) => !SHARED.has(scheme));
    const unregistrable = own.find(({ scheme }) => !registrable(scheme));
    if (unregistrable !== undefined) {
      refuse(
        `this app registers ${unregistrable.scheme}:, which Domicile's engine keeps for itself`,
      );
    } else if (own.length > 0) {
      send({
        schemes: own.map((scheme) => ({
          privileges: asked(scheme),
          scheme: scheme.scheme,
        })),
        type: "register_schemes",
      });
    }
  };
