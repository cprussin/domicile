// The stand-in for Electron's `session`: one per partition, each with its own
// protocol handlers, webRequest listeners, cookies, storage and permission
// handlers. Each is a partition inside the app's own in the engine,
// so no session reaches another app's storage. See "Requests" in
// docs/architecture/ELECTRON-APPS.md.

import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { isAbsolute } from "node:path";

import type { IncomingPreconnect } from "../engine.ts";
import { Priority, say } from "../journal.ts";
import type { CertificateVerifyProc } from "./certificates.ts";
import type {
  createDevicePermissions,
  DeviceHandlers,
  DevicePermissionHandler,
  USBProtectedClassesHandler,
} from "./device-permissions.ts";
import type {
  createDisplayMedia,
  DisplayMediaRequestHandler,
  SetDisplayMediaRequestHandler,
} from "./display-media.ts";
import { EXTENSIONS } from "./extensions.ts";
import { fetchWithFiles } from "./file-fetch.ts";

import type { SessionNetwork } from "./network.ts";
import type { NetworkEmulationOptions } from "./network-emulation.ts";
import { createNetworkEmulation } from "./network-emulation.ts";
import type { PageMethod } from "./page-control.ts";
import type {
  createPermissions,
  PermissionCheckHandler,
  PermissionRequestHandler,
  Permissions,
} from "./permissions.ts";
import type { createProtocols, Protocol } from "./protocol.ts";
import type { ProxyConfig } from "./proxy.ts";
import type { ServiceWorkerEvent } from "./service-workers.ts";
import { createServiceWorkers } from "./service-workers.ts";
import type {
  ClearDataOptions,
  ClearStorageDataOptions,
  Cookies,
  createSessionCalls,
  ResolveHostOptions,
  SessionCalls,
  SharedDictionaryIsolationKey,
} from "./session-calls.ts";
import type { CookieRequest } from "./session-cookies.ts";
import { cookieHeader, giveJar, keepCookies } from "./session-cookies.ts";
import type { createWebRequests, WebRequest } from "./web-request.ts";

const partitions = new WeakMap<Session, string>();
/** What each session's calls are, for learnStoragePath. */
const sessionCalls = new WeakMap<Session, SessionCalls>();
/** Where each persistent session keeps its data, once the engine says. */
const storagePaths = new WeakMap<Session, string>();
/** Each session's service workers, from the app's first use. */
const watchedWorkers = new WeakMap<
  Session,
  ReturnType<typeof createServiceWorkers>
>();

/** Each session's network, which the app's own requests go out with. */
const networks = new WeakMap<Session, SessionNetwork>();

/** The network `session`'s requests go out with. */
export const networkOf = (session: object | undefined): SessionNetwork => {
  const network = networks.get(session as Session);
  if (network === undefined) {
    // Electron's words.
    throw new TypeError("`session` should be an instance of the Session class");
  } else {
    return network;
  }
};

/** Each session's network emulation, which its pages follow. */
const emulations = new WeakMap<
  Session,
  ReturnType<typeof createNetworkEmulation>
>();

/** Each session's pages, which carry its downloadURL. */
const sessionPages = new WeakMap<Session, Set<SessionPage>>();

/** A page as its session uses it. */
type SessionPage = {
  readonly set: (method: PageMethod) => void;
  readonly isOpen: () => boolean;
  readonly webContents: {
    readonly downloadURL: (url: string, options?: DownloadUrlOptions) => void;
  };
};

/** downloadURL's options, as Electron's. */
export type DownloadUrlOptions = {
  readonly headers?: Readonly<Record<string, string>> | undefined;
};

/** Electron's `PreloadScript`. */
type PreloadScript = {
  readonly type: "frame" | "service-worker";
  readonly id: string;
  readonly filePath: string;
};

/** Electron's `PreloadScriptRegistration`, the keys the host takes. */
type PreloadScriptRegistration = {
  readonly type: "frame" | "service-worker";
  readonly id?: string;
  readonly filePath: string;
  readonly matches?: readonly string[];
  readonly excludeMatches?: readonly string[];
  readonly includeGlobs?: readonly string[];
  readonly excludeGlobs?: readonly string[];
};

/** Electron's SSLConfigConfig. */
type SSLConfig = {
  readonly disabledCipherSuites?: readonly number[];
  readonly maxVersion?: TLSVersion;
  readonly minVersion?: TLSVersion;
};

type TLSVersion = "tls1" | "tls1.1" | "tls1.2" | "tls1.3";

/** Electron's `Session`, as far as the host has it. */
export class Session extends EventEmitter {
  readonly cookies: Cookies;
  readonly #calls: SessionCalls;
  readonly #network: SessionNetwork;
  readonly #permissions: Permissions;
  readonly #devices: DeviceHandlers;
  readonly #setDisplayMediaRequestHandler: SetDisplayMediaRequestHandler;

  readonly protocol: Protocol;
  readonly webRequest: WebRequest;

  constructor(
    partition: string,
    protocol: Protocol,
    webRequest: WebRequest,
    calls: SessionCalls,
    permissions: Permissions,
    network: SessionNetwork,
    setDisplayMediaRequestHandler: SetDisplayMediaRequestHandler,
    devices: DeviceHandlers,
  ) {
    super();
    this.protocol = protocol;
    this.webRequest = webRequest;
    partitions.set(this, partition);
    sessionCalls.set(this, calls);
    this.cookies = calls.cookies;
    giveJar(this, {
      cookies: calls.cookies,
      refused: (why) => {
        say(Priority.Debug, `electron-host: ${why}`);
      },
      send: (input, init) => this.#send(input, init),
    });
    this.#calls = calls;
    this.#network = network;
    networks.set(this, network);
    this.#permissions = permissions;
    this.#devices = devices;
    this.#setDisplayMediaRequestHandler = setDisplayMediaRequestHandler;
    emulations.set(this, this.#emulation);
    sessionPages.set(this, this.#pages);
  }

  readonly #emulation = createNetworkEmulation();
  readonly #pages = new Set<SessionPage>();

  /**
   * Downloads `url`, which `will-download` hears of. The engine downloads for
   * a page, so the session needs one open.
   */
  downloadURL(url: string, options?: DownloadUrlOptions) {
    const page = [...this.#pages].find((each) => each.isOpen());
    if (page === undefined) {
      throw new Error(
        "session.downloadURL needs an open window of the session",
      );
    } else {
      page.webContents.downloadURL(url, options);
    }
  }

  enableNetworkEmulation(options: NetworkEmulationOptions) {
    this.#emulation.enable(options);
  }

  disableNetworkEmulation() {
    this.#emulation.disable();
  }

  /** Watched from the app's first use, as an app reaches for it as it starts. */
  get serviceWorkers() {
    const found = watchedWorkers.get(this);
    if (found === undefined) {
      const made = createServiceWorkers(this.#calls.watchServiceWorkers);
      watchedWorkers.set(this, made);
      return made.serviceWorkers;
    } else {
      return found.serviceWorkers;
    }
  }

  /**
   * The engine keeps no net log for the app yet: logging never starts, and
   * asking it to says so.
   */
  readonly netLog = {
    currentlyLogging: false,
    startLogging: (_path: string, _options?: unknown) =>
      Promise.reject(
        new Error("Domicile's engine doesn't keep a net log for the app yet"),
      ),
    stopLogging: () => Promise.resolve(),
  };

  readonly extensions = EXTENSIONS;
  readonly getAllExtensions = EXTENSIONS.getAllExtensions;
  readonly getExtension = EXTENSIONS.getExtension;
  readonly loadExtension = EXTENSIONS.loadExtension;
  readonly removeExtension = EXTENSIONS.removeExtension;

  #spellCheckEnabled = true;
  #spellCheckLanguages = ["en-US"];
  readonly #spellCheckWords = new Set<string>();
  #preloads: PreloadScript[] = [];
  /** The ids setPreloads registered, which its next call replaces. */
  #setPreloadIds = new Set<string>();

  /**
   * The engine checks spelling in its pages as the desktop's browser does,
   * so what the app sets here is kept for it to read back, not applied.
   */
  setSpellCheckerEnabled(enabled: boolean) {
    this.#spellCheckEnabled = enabled;
  }

  isSpellCheckerEnabled() {
    return this.#spellCheckEnabled;
  }

  get spellCheckerEnabled() {
    return this.#spellCheckEnabled;
  }

  set spellCheckerEnabled(enabled: boolean) {
    this.#spellCheckEnabled = enabled;
  }

  setSpellCheckerLanguages(languages: readonly string[]) {
    this.#spellCheckLanguages = [...languages];
  }

  getSpellCheckerLanguages() {
    return [...this.#spellCheckLanguages];
  }

  get availableSpellCheckerLanguages() {
    return [...this.#spellCheckLanguages];
  }

  setSpellCheckerDictionaryDownloadURL(_url: string): void {
    // Nothing to do on Domicile: see above.
  }

  addWordToSpellCheckerDictionary(word: string) {
    this.#spellCheckWords.add(word);
    return true;
  }

  removeWordFromSpellCheckerDictionary(word: string) {
    return this.#spellCheckWords.delete(word);
  }

  listWordsInSpellCheckerDictionary() {
    return Promise.resolve([...this.#spellCheckWords]);
  }

  /**
   * A request from the main process with this session's cookies, as
   * Electron's goes out with them, keeping the cookies it sets.
   */
  fetch(input: string | Request, init?: RequestInit) {
    return this.#send(input, init);
  }

  async #send(input: string | Request, init?: RequestInit) {
    return await fetchWithFiles(this.#network, input, init, (request) => {
      const origin = request.headers.get("origin") ?? undefined;
      const asked = (url: string, from: readonly string[]): CookieRequest => ({
        // As Electron's, which has no origin to compare without the header.
        credentials:
          request.credentials === "same-origin" && origin === undefined
            ? "include"
            : request.credentials,
        from,
        origin,
        url,
      });
      return {
        header: (url, from) => cookieHeader(this, asked(url, from)),
        keep: (url, from, response) =>
          keepCookies(this, asked(url, from), response),
      };
    });
  }

  resolveProxy(url = "") {
    return this.#calls.resolveProxy(url);
  }

  setProxy(config?: ProxyConfig) {
    return this.#calls.setProxy(config);
  }

  forceReloadProxyConfig() {
    return this.#calls.forceReloadProxyConfig();
  }

  closeAllConnections() {
    return this.#calls.closeAllConnections();
  }

  clearHostResolverCache() {
    return this.#calls.clearHostResolverCache();
  }

  /**
   * The engine signs in with NTLM or Kerberos only where its own policy
   * allows, as Chrome does, so the app's list changes nothing yet. Slack sets
   * one as it starts.
   */
  allowNTLMCredentialsForDomains(_domains: string): void {
    // Nothing to do on Domicile: see above.
  }

  /** The engine writes a page's storage out itself. */
  flushStorageData(): void {
    // Nothing to do on Domicile: see above.
  }

  getCacheSize() {
    return Promise.resolve(0);
  }

  /** Opens connections to `url` early, in the session's network. */
  preconnect(options: { url: string; numSockets?: number }) {
    this.#calls.preconnect(options);
  }

  isPersistent() {
    const partition = partitions.get(this) ?? "";
    return partition === "" || partition.startsWith("persist:");
  }

  /**
   * A frame preload runs in each page of the session the app opens from
   * then on, before the page's own, as each window's preload does.
   */
  registerPreloadScript(script: PreloadScriptRegistration) {
    const id = script.id ?? randomUUID();
    if (this.#preloads.some((each) => each.id === id)) {
      throw new Error(
        `a preload script ${JSON.stringify(id)} is already registered`,
      );
    } else if (!isAbsolute(script.filePath)) {
      throw new Error(
        `a preload script's filePath must be absolute, not ${script.filePath}`,
      );
    } else if (script.type === "service-worker") {
      throw new Error(
        "Domicile's engine runs no preload in service workers yet",
      );
    } else if (
      [
        script.matches,
        script.excludeMatches,
        script.includeGlobs,
        script.excludeGlobs,
      ].some((patterns) => patterns !== undefined)
    ) {
      throw new Error(
        "Domicile's engine runs a session's preloads in every page, so it can't match them yet",
      );
    }
    this.#preloads = [
      ...this.#preloads,
      { filePath: script.filePath, id, type: script.type },
    ];
    return id;
  }

  unregisterPreloadScript(id: string) {
    if (!this.#preloads.some((each) => each.id === id)) {
      throw new Error(`no preload script ${JSON.stringify(id)} is registered`);
    }
    this.#preloads = this.#preloads.filter((each) => each.id !== id);
    this.#setPreloadIds.delete(id);
  }

  getPreloadScripts() {
    return this.#preloads.map((script) => ({ ...script }));
  }

  /** Electron's older form: the frame preloads it last set. */
  setPreloads(preloads: readonly string[]) {
    for (const id of this.#setPreloadIds) {
      this.unregisterPreloadScript(id);
    }
    this.#setPreloadIds = new Set(
      preloads.map((filePath) =>
        this.registerPreloadScript({ filePath, type: "frame" }),
      ),
    );
  }

  getPreloads() {
    return framePreloadsOf(this);
  }

  /** Where the engine keeps the session's data; null for one in memory. */
  getStoragePath() {
    if (this.isPersistent()) {
      const path = storagePaths.get(this);
      if (path === undefined) {
        throw new Error(
          `the engine hasn't named session ${JSON.stringify(sessionPartition(this))}'s storage path yet`,
        );
      } else {
        return path;
      }
    } else {
      return null;
    }
  }

  get storagePath() {
    return this.getStoragePath();
  }

  setCodeCachePath(path: string) {
    this.#calls.setCodeCachePath(path);
  }

  clearCodeCaches(options: { urls?: readonly string[] }) {
    return this.#calls.clearCodeCaches(options);
  }

  clearData(options?: ClearDataOptions) {
    return this.#calls.clearData(options);
  }

  clearAuthCache() {
    return this.#calls.clearAuthCache();
  }

  resolveHost(host: string, options?: ResolveHostOptions) {
    return this.#calls.resolveHost(host, options);
  }

  clearSharedDictionaryCache() {
    return this.#calls.clearSharedDictionaryCache();
  }

  clearSharedDictionaryCacheForIsolationKey(key: SharedDictionaryIsolationKey) {
    return this.#calls.clearSharedDictionaryCacheForIsolationKey(key);
  }

  getSharedDictionaryInfo(key: SharedDictionaryIsolationKey) {
    return this.#calls.getSharedDictionaryInfo(key);
  }

  getSharedDictionaryUsageInfo() {
    return this.#calls.getSharedDictionaryUsageInfo();
  }

  /**
   * A blob's data, by the UUID a request's uploadData names. The engine's
   * webRequest names no blob, so there is none the app could ask for.
   */
  getBlobData(identifier: string): Promise<Buffer> {
    return Promise.reject(
      new Error(
        `no blob ${identifier}: Domicile's engine names no blob to the app`,
      ),
    );
  }

  /**
   * Has `proc` check the certificate of each server the session connects to,
   * in place of the engine's word on it; `null` goes back to that.
   */
  setCertificateVerifyProc(proc: CertificateVerifyProc | null): void {
    this.#network.setCertificateVerifyProc(proc);
  }

  /**
   * Asks `handler` whether a page may use a device, in place of what the app
   * picked before; `null` goes back to that.
   */
  setDevicePermissionHandler(handler: DevicePermissionHandler | null): void {
    this.#devices.setDevicePermissionHandler(handler);
  }

  /**
   * Asks `handler`, once, which kinds of USB interface pages may not claim;
   * `null` goes back to WebUSB's own list.
   */
  setUSBProtectedClassesHandler(
    handler: USBProtectedClassesHandler | null,
  ): void {
    this.#devices.setUSBProtectedClassesHandler(handler);
  }

  // A page has no `navigator.bluetooth` in Electron on Linux, so nothing pairs.
  setBluetoothPairingHandler(_handler: unknown): void {
    // Nothing to do on Domicile: see above.
  }

  /**
   * Takes what the engine's own TLS already does: TLS 1.2 and up, with its own
   * ciphers. WebCord asks for that. Throws on anything narrower, so an app
   * never believes it has it.
   */
  setSSLConfig(config: SSLConfig): void {
    const { disabledCipherSuites = [], maxVersion, minVersion } = config;
    if (
      minVersion === "tls1.3" ||
      (maxVersion !== undefined && maxVersion !== "tls1.3") ||
      disabledCipherSuites.length > 0
    ) {
      throw new Error(
        `Domicile's engine takes TLS 1.2 and 1.3 with its own ciphers, and can't narrow them for an app: ${JSON.stringify(config)}`,
      );
    }
  }

  setPermissionRequestHandler(handler: PermissionRequestHandler | null) {
    this.#permissions.setPermissionRequestHandler(handler);
  }

  setPermissionCheckHandler(handler: PermissionCheckHandler | null) {
    this.#permissions.setPermissionCheckHandler(handler);
  }

  setDisplayMediaRequestHandler(
    handler: DisplayMediaRequestHandler | null,
    options?: { useSystemPicker?: boolean },
  ) {
    this.#setDisplayMediaRequestHandler(handler, options);
  }

  clearStorageData(options?: ClearStorageDataOptions) {
    return this.#calls.clearStorageData(options);
  }

  clearCache() {
    return this.#calls.clearCache();
  }

  setUserAgent(userAgent: string, acceptLanguages?: string) {
    this.#calls.setUserAgent(userAgent, acceptLanguages);
  }

  getUserAgent() {
    return this.#calls.getUserAgent();
  }
}

/** The Electron partition `session` was made for, "" the app's own. */
export const sessionPartition = (session: Session) => {
  const partition = partitions.get(session);
  if (partition === undefined) {
    throw new Error("every Session is made by createSessions");
  } else {
    return partition;
  }
};

/**
 * Electron's `session` module for an app whose protocols are `protocols`,
 * whose webRequest listeners are `webRequests`, whose session calls go
 * through `calls`, whose permission handlers are `permissions`, whose
 * networks `networkFor` gives, whose
 * getDisplayMedia() it answers through `displayMedia` and whose devices it
 * allows through `devicePermissions`. `created` hears
 * each session as it is made, for `app`'s `session-created`.
 */
export const createSessions = (
  protocols: ReturnType<typeof createProtocols>,
  webRequests: ReturnType<typeof createWebRequests>,
  calls: ReturnType<typeof createSessionCalls>,
  permissions: ReturnType<typeof createPermissions>,
  created: (session: Session) => void,
  networkFor: (partition: string) => SessionNetwork,
  displayMedia: ReturnType<typeof createDisplayMedia>,
  devicePermissions: ReturnType<typeof createDevicePermissions>,
) => {
  const made = new Map<string, Session>();
  /** The engine's dictionaries loaded so far, which every session checks with. */
  const dictionaries = new Set<string>();
  const fromPartition = (partition: string) => {
    const found = made.get(partition);
    if (found === undefined) {
      const session = new Session(
        partition,
        protocols.forSession(partition),
        webRequests.forSession(partition),
        calls.forSession(partition),
        permissions.forSession(partition),
        networkFor(partition),
        displayMedia.forSession(partition),
        devicePermissions.forSession(partition),
      );
      made.set(partition, session);
      created(session);
      // After the app's listeners, as Electron loads a session's dictionaries
      // once it is made. Those loaded later each session hears as they load.
      const loaded = [...dictionaries];
      setImmediate(() => {
        for (const language of loaded) {
          session.emit(
            "spellcheck-dictionary-initialized",
            eventOf(),
            language,
          );
        }
      });
      return session;
    } else {
      return found;
    }
  };
  /**
   * The persistent session named by `path`. The engine keeps its storage in
   * the app's profile, as every session's, rather than at `path`.
   */
  const fromPath = (path: string, _options?: { cache?: boolean }) => {
    if (isAbsolute(path)) {
      return fromPartition(`persist:${path}`);
    } else {
      throw new Error("An absolute path is required");
    }
  };
  const madeNamed = (name: string) => {
    const session = made.get(name);
    if (session === undefined) {
      throw new Error(
        `the engine named session ${JSON.stringify(name)}, which the app never made`,
      );
    } else {
      return session;
    }
  };
  /** Fires `preconnect` on the session a page's resource hint was in. */
  const heardPreconnect = (preconnect: IncomingPreconnect) => {
    madeNamed(preconnect.session).emit(
      "preconnect",
      eventOf(),
      preconnect.url,
      preconnect.allow_credentials,
    );
  };
  /**
   * Fires `spellcheck-dictionary-initialized` on every session, as the app's
   * sessions share the engine's dictionaries.
   */
  const heardDictionary = ({ language }: { readonly language: string }) => {
    dictionaries.add(language);
    for (const session of made.values()) {
      session.emit("spellcheck-dictionary-initialized", eventOf(), language);
    }
  };
  /** Passes `event` to the service workers of the session it names. */
  const heardServiceWorker = (event: ServiceWorkerEvent) => {
    const session = made.get(event.session);
    const watching =
      session === undefined ? undefined : watchedWorkers.get(session);
    if (watching === undefined) {
      throw new Error(
        `the engine reported a service worker of session ${JSON.stringify(event.session)}, which watches none`,
      );
    }
    watching.heard(event);
  };
  return {
    defaultSession: fromPartition(""),
    fromPartition,
    fromPath,
    heardDictionary,
    heardPreconnect,
    heardServiceWorker,
  };
};

/**
 * Has `page`, one of `session`'s, emulate the session's network conditions and
 * carry its downloadURL from now on, until the returned stop.
 */
export const joinSession = (session: Session, page: SessionPage) => {
  const emulation = emulations.get(session);
  const joined = sessionPages.get(session);
  if (emulation === undefined || joined === undefined) {
    throw new Error("every Session is made by createSessions");
  } else {
    const stopEmulating = emulation.follow(page);
    joined.add(page);
    return () => {
      stopEmulating();
      joined.delete(page);
    };
  }
};

/** Electron's `Event` for a session's events, which nothing prevents. */
const eventOf = () => ({ preventDefault: () => undefined });

/** The frame preloads `session` runs in each page, in order. */
export const framePreloadsOf = (session: Session) =>
  session
    .getPreloadScripts()
    .filter(({ type }) => type === "frame")
    .map(({ filePath }) => filePath);

/** Asks the engine where `session` keeps its data, for getStoragePath. */
export const learnStoragePath = async (session: Session) => {
  const calls = sessionCalls.get(session);
  if (calls === undefined) {
    throw new Error("every Session is made by createSessions");
  } else if (session.isPersistent()) {
    storagePaths.set(session, await calls.storagePath());
  }
};
