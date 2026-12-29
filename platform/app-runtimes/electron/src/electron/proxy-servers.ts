// Which proxy one of the app's own requests goes through, of those the engine
// resolves for its URL: the session's, or the system's.

/** A proxy a request goes through. */
export type ProxyServer = {
  /** What it takes: "http" and "https" are HTTP proxies, reached so. */
  readonly kind: "http" | "https" | "socks4" | "socks5";
  /** Without the brackets of an IPv6 address. */
  readonly host: string;
  readonly port: number;
  /** The `Proxy-Authorization` it is sent, once the app signed in to it. */
  readonly authorization?: string | undefined;
};

/** The kinds as a resolved list names them ("PROXY a.test:8080;DIRECT"). */
const KINDS: ReadonlyMap<string, ProxyServer["kind"]> = new Map([
  ["HTTPS", "https"],
  ["PROXY", "http"],
  ["SOCKS", "socks4"],
  ["SOCKS5", "socks5"],
]);

/** How long Chromium leaves a proxy it couldn't reach for the others. */
const LEFT_FOR = 5 * 60 * 1000;

/** The proxies of `resolved`, in order; `undefined` is no proxy. */
const proxiesOf = (resolved: string): (ProxyServer | undefined)[] =>
  resolved
    .split(";")
    .map((one) => one.trim())
    .filter((one) => one !== "")
    .map((one) => {
      const [, name, host, port] =
        /^(\S+)(?:\s+\[?([^\s\]]+)\]?:(\d+))?$/.exec(one) ?? [];
      const kind = KINDS.get(name ?? "");
      if (name === "DIRECT") {
        return undefined;
      } else if (
        kind === undefined ||
        host === undefined ||
        port === undefined
      ) {
        throw new Error(
          `the engine resolved a proxy Domicile can't use: ${one}`,
        );
      } else {
        return { host, kind, port: Number(port) };
      }
    });

const nameOf = ({ host, kind, port }: ProxyServer) => `${kind} ${host}:${port}`;

/**
 * A session's proxies. `resolve` gives the engine's list for a URL, and
 * `reaches` whether a proxy takes a connection, asked only when the list has
 * another to go to.
 */
export const createProxies = ({
  now = Date.now,
  reaches,
  resolve,
}: {
  readonly now?: () => number;
  readonly reaches: (proxy: ProxyServer) => Promise<boolean>;
  readonly resolve: (url: string) => Promise<string>;
}) => {
  const leftUntil = new Map<string, number>();
  const signIns = new Map<string, string>();
  const isLeft = (proxy: ProxyServer | undefined) =>
    proxy !== undefined && (leftUntil.get(nameOf(proxy)) ?? 0) > now();
  return {
    /** The proxy a request to `url` goes through, or none. */
    proxyFor: async (url: string): Promise<ProxyServer | undefined> => {
      const listed = proxiesOf(await resolve(url));
      if (listed.length === 0) {
        throw new Error("net::ERR_NO_SUPPORTED_PROXIES");
      }
      const inOrder = [
        ...listed.filter((proxy) => !isLeft(proxy)),
        ...listed.filter(isLeft),
      ];
      const last = inOrder.pop();
      let chosen = last;
      for (const proxy of inOrder) {
        if (proxy === undefined || (await reaches(proxy))) {
          chosen = proxy;
          break;
        }
        leftUntil.set(nameOf(proxy), now() + LEFT_FOR);
      }
      return chosen === undefined
        ? undefined
        : { ...chosen, authorization: signIns.get(nameOf(chosen)) };
    },
    /** Sends `proxy` `authorization` from now on. */
    signIn: (proxy: ProxyServer, authorization: string) => {
      signIns.set(nameOf(proxy), authorization);
    },
  };
};
