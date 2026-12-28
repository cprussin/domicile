import type { AskCertificate, CertificateVerifyProc } from "./certificates.ts";
import { createCertificateChecks, nameOfNodeError } from "./certificates.ts";
import type { ProxyServer } from "./proxy-servers.ts";
import { createProxies } from "./proxy-servers.ts";
import type { EngineSSLConfig, NodeTLS, SSLConfig } from "./ssl-config.ts";
import { engineSSLConfigOf, nodeTLSOf } from "./ssl-config.ts";

/** What Node's WebSocket takes of a socket the app opens. */
type SocketOptions = {
  readonly headers: Record<string, string>;
  readonly protocols: string | string[] | undefined;
};

/** What sends an app's requests to any address. */
type Sender = {
  /** `new WebSocket(url, options)`, with the headers Node's takes. */
  readonly connect: (url: string, options: SocketOptions) => WebSocket;
  readonly fetch: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>;
};

/**
 * The network of the app's realm, which Electron's `net`, `session.fetch`,
 * `WebSocket` and `http` protocols send the app's requests with, to any
 * address (host-hand-offs.ts's `appNetwork`). The host's own `fetch` and
 * `WebSocket` reach only what its policy names.
 */
export type AppNetwork = Sender & {
  /** Whether `proxy` takes a connection. */
  readonly reaches: (proxy: ProxyServer) => Promise<boolean>;
  /**
   * The same network through `proxy`, when there is one, asking `ask` about
   * each server's certificate before anything is sent to it, with `tls` when
   * the app narrowed it.
   */
  readonly through: (way: {
    readonly ask: AskCertificate;
    readonly proxy: ProxyServer | undefined;
    readonly tls: NodeTLS | undefined;
  }) => Sender;
};

/** What sends the app's requests, each through the proxy its URL goes by. */
export type Network = {
  readonly connect: (url: string, options: SocketOptions) => Promise<WebSocket>;
  /** One request, which follows no redirect: each may take another proxy. */
  readonly fetch: (
    input: string | Request,
    init?: Omit<RequestInit, "redirect"> & {
      readonly redirect?: "error" | "manual";
    },
  ) => Promise<Response>;
};

/** A session's network, whose certificates the app may check itself. */
export type SessionNetwork = Network & {
  readonly checks: ReturnType<typeof createCertificateChecks>;
  readonly setCertificateVerifyProc: (
    proc: CertificateVerifyProc | null,
  ) => void;
  readonly setSSLConfig: (config: SSLConfig) => void;
};

/** A proxy's question for a user name and password. */
export type ProxyChallenge = {
  /** The `Proxy-Authenticate` it sent. */
  readonly challenge: string;
  readonly proxy: ProxyServer;
  /** Has the session's requests sign in to it with `authorization`. */
  readonly signIn: (authorization: string) => void;
};

/** What a proxy asked for in place of each response or failure it gave. */
const challenges = new WeakMap<object, ProxyChallenge>();

/** What a proxy asked for in place of `outcome`, a `fetch`'s, if it did. */
export const proxyChallengeOf = (
  outcome: Response | Error,
): ProxyChallenge | undefined => challenges.get(outcome);

/**
 * Each session's network, by Electron partition ("" the app's own).
 * `resolveProxy` gives the proxies a partition's request to a URL goes by, and
 * `checked` hears the first time the app checks a partition's certificates, and
 * `narrowed` each TLS it gives one.
 */
export const createSessionNetworks = (
  network: AppNetwork,
  resolveProxy: (partition: string, url: string) => Promise<string>,
  checked: (partition: string) => void,
  narrowed: (partition: string, config: EngineSSLConfig) => void,
) => {
  const made = new Map<string, SessionNetwork>();
  return (partition: string): SessionNetwork => {
    const found =
      made.get(partition) ??
      createSessionNetwork(
        network,
        (url) => resolveProxy(partition, url),
        () => {
          checked(partition);
        },
        (config) => {
          narrowed(partition, config);
        },
      );
    made.set(partition, found);
    return found;
  };
};

/** One session's network, whose proxies `resolve` gives. See above. */
export const createSessionNetwork = (
  network: AppNetwork,
  resolve: (url: string) => Promise<string>,
  checked: () => void = () => undefined,
  narrowed: (config: EngineSSLConfig) => void = () => undefined,
): SessionNetwork => {
  const checks = createCertificateChecks();
  const { proxyFor, signIn } = createProxies({
    reaches: network.reaches,
    resolve,
  });
  /** Each way made so far, whose connections it keeps. */
  const ways = new Map<string, Sender>();
  /** Set for good: the answers its check had hold after the app's goes. */
  let checksCertificates = false;
  let tls: NodeTLS | undefined;
  const through = (proxy: ProxyServer | undefined): Sender => {
    if (proxy === undefined && !checksCertificates && tls === undefined) {
      return network;
    }
    const key = JSON.stringify([proxy, tls]);
    const found =
      ways.get(key) ?? network.through({ ask: checks.ask, proxy, tls });
    ways.set(key, found);
    return found;
  };
  return {
    checks,
    connect: async (url, options) =>
      through(await proxyFor(url)).connect(url, options),
    fetch: async (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      // Of what fetch takes, a data: or blob: URL reaches no server.
      const proxy = /^https?:/i.test(url) ? await proxyFor(url) : undefined;
      /** `outcome`, with what `proxy` asked for in its place. */
      const challenged = <O extends object>(outcome: O, challenge: unknown) => {
        if (proxy !== undefined && typeof challenge === "string") {
          challenges.set(outcome, {
            challenge,
            proxy,
            signIn: (authorization) => {
              signIn(proxy, authorization);
            },
          });
        }
        return outcome;
      };
      try {
        const response = await through(proxy).fetch(input, init);
        return response.status === 407
          ? challenged(response, response.headers.get("proxy-authenticate"))
          : response;
      } catch (error) {
        const cause = causeOf(error);
        const name = nameOfFailure(cause);
        throw name === undefined
          ? error
          : challenged(new Error(name, { cause: error }), cause?.challenge);
      }
    },
    setCertificateVerifyProc: (proc) => {
      checks.set(proc);
      if (proc !== null && !checksCertificates) {
        checksCertificates = true;
        checked();
      }
    },
    setSSLConfig: (config) => {
      const engine = engineSSLConfigOf(config);
      tls = nodeTLSOf(engine);
      narrowed(engine);
    },
  };
};

type Cause = { challenge?: unknown; code?: unknown; message?: unknown };

const causeOf = (error: unknown): Cause | undefined =>
  error instanceof Error && error.cause instanceof Error
    ? error.cause
    : undefined;

/** Electron's name for why a certificate or a proxy failed a `fetch`. */
const nameOfFailure = (cause: Cause | undefined) =>
  typeof cause?.message === "string" && cause.message.startsWith("net::")
    ? cause.message
    : nameOfNodeError(cause?.code);
