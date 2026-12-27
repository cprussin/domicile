// The stand-in for Electron's `net`: requests from the main process, with
// the app's `fetch`, which goes out as Electron's `net` does.

import { lookup } from "node:dns/promises";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";

import { fetchWithFiles } from "./file-fetch.ts";
import type { Network } from "./network.ts";
import { proxyChallengeOf } from "./network.ts";
import { isOnline } from "./online.ts";
import type { Hop } from "./redirects.ts";
import { headersToDrop, MAX_REDIRECTS, redirectOf } from "./redirects.ts";
import type { CookieRequest } from "./session-cookies.ts";
import { cookieHeader, keepCookies, sendAs } from "./session-cookies.ts";

/** Electron's `session` module, whose cookies the app's requests go by. */
type Sessions = {
  readonly defaultSession: object;
  readonly fromPartition: (partition: string) => object;
};

/** What the requests of `session` go out with: a utility process has none. */
type NetworkOf = (session: object | undefined) => Network;

type RequestOptions = {
  readonly method?: string;
  readonly url?: string;
  readonly protocol?: string;
  readonly hostname?: string;
  readonly host?: string;
  readonly port?: number;
  readonly path?: string;
  readonly headers?: Record<string, string | string[]>;
  readonly redirect?: "follow" | "error" | "manual";
  /** The session its cookies are in. */
  readonly session?: object;
  /** Its name instead; the default session without either. */
  readonly partition?: string;
  readonly useSessionCookies?: boolean;
  readonly credentials?: CookieRequest["credentials"];
  /** The origin it is for, over its `Origin` header. */
  readonly origin?: string;
};

/** Electron's `IncomingMessage`: a readable body with the status and headers. */
const incomingMessage = (response: Response) => {
  const byName: Record<string, string | string[]> = {};
  const rawHeaders: string[] = [];
  response.headers.forEach((value, name) => {
    rawHeaders.push(name, value);
    byName[name] =
      name === "set-cookie" ? response.headers.getSetCookie() : value;
  });
  const body =
    response.body === null
      ? Readable.from([])
      : Readable.fromWeb(
          response.body as import("node:stream/web").ReadableStream,
        );
  // Copies, as numbers and strings, onto the stream the app reads.
  return Object.assign(body, {
    headers: byName,
    httpVersion: "1.1",
    httpVersionMajor: 1,
    httpVersionMinor: 1,
    rawHeaders,
    statusCode: Number(response.status),
    statusMessage: String(response.statusText),
  });
};

const urlOf = (options: string | RequestOptions) => {
  if (typeof options === "string") {
    return options;
  } else if (options.url === undefined) {
    return `${options.protocol ?? "http:"}//${hostOf(options)}${options.path ?? "/"}`;
  } else {
    return options.url;
  }
};

/**
 * Electron's: `host`, which carries its own port, over `hostname` and
 * `port`. Electron skips a port of 0 or NaN, as it does any falsy one.
 */
const hostOf = (options: RequestOptions) => {
  if (options.host === undefined) {
    const port =
      Number.isFinite(options.port) && options.port !== 0
        ? `:${options.port}`
        : "";
    return `${options.hostname ?? "localhost"}${port}`;
  } else {
    return options.host;
  }
};

type Heard = (response: ReturnType<typeof incomingMessage>) => void;

/**
 * Electron's `ClientRequest`: write the body, `end`, then hear `response`,
 * which `heard`, as Node's `http.request` takes it, hears too.
 */
export const clientRequest = (
  networkOf: NetworkOf,
  options: string | RequestOptions,
  heard?: Heard,
  sessions?: Sessions,
) => {
  const request = new EventEmitter();
  if (heard !== undefined) {
    request.once("response", heard);
  }
  const url = urlOf(options);
  const opts: RequestOptions = typeof options === "string" ? {} : options;
  const session = opts.session ?? sessions?.fromPartition(opts.partition ?? "");
  const headers = new Headers();
  for (const [name, value] of Object.entries(opts.headers ?? {})) {
    for (const each of [value].flat()) {
      headers.append(name, each);
    }
  }
  const chunks: Uint8Array[] = [];
  const abort = new AbortController();
  /** Whether the app follows the redirect it is hearing of. */
  let follows = false;
  let ended = false;
  /** The response, once it starts. */
  let message: ReturnType<typeof incomingMessage> | undefined;

  /**
   * The response to `hop`, past its redirects. The app hears of each, and
   * with `redirect: "manual"` says whether to follow it. `from` is what
   * redirected to it.
   */
  const responseTo = async (
    hop: Hop<Buffer>,
    from: readonly string[] = [],
  ): Promise<Response> => {
    const { body, method, url } = hop;
    const asked: CookieRequest = {
      // Electron's sends none unless the app asks.
      credentials:
        opts.credentials ?? (opts.useSessionCookies ? "include" : "omit"),
      from,
      origin: opts.origin ?? headers.get("origin") ?? undefined,
      url,
    };
    const go = async () => {
      const sent = new Headers(headers);
      const cookie =
        session === undefined || sent.has("cookie")
          ? undefined
          : await cookieHeader(session, asked);
      if (cookie !== undefined) {
        sent.set("cookie", cookie);
      }
      const response = await pastProxy(request, () =>
        networkOf(session).fetch(url, {
          body,
          headers: sent,
          method,
          redirect: opts.redirect === "error" ? "error" : "manual",
          signal: abort.signal,
        }),
      );
      if (session !== undefined) {
        await keepCookies(session, asked, response);
      }
      return response;
    };
    const first = await go();
    const signIn = await signInToSite(request, url, first);
    if (signIn !== undefined) {
      headers.set("authorization", signIn);
    }
    const response = signIn === undefined ? first : await go();
    const next = redirectOf(hop, response);
    if (next === undefined) {
      return response;
    } else if (from.length === MAX_REDIRECTS) {
      throw new Error("net::ERR_TOO_MANY_REDIRECTS");
    } else {
      await response.body?.cancel();
      follows = opts.redirect !== "manual";
      request.emit(
        "redirect",
        response.status,
        next.method,
        next.url,
        valuesByName(response.headers),
      );
      abort.signal.throwIfAborted();
      if (follows) {
        for (const name of headersToDrop(hop, next)) {
          headers.delete(name);
        }
        return responseTo(next, [...from, url]);
      } else {
        throw new Error("Redirect was canceled");
      }
    }
  };

  const send = async () => {
    try {
      const body = Buffer.concat(chunks);
      const response = await responseTo({
        // A GET with a body fails, even an empty one.
        body: body.length === 0 ? undefined : body,
        method: opts.method ?? "GET",
        url,
      });
      message = incomingMessage(response);
      request.emit("response", message);
      message.on("end", () => request.emit("close"));
      message.on("error", (error) => {
        request.emit("error", error);
        request.emit("close");
      });
    } catch (error) {
      if (abort.signal.aborted) {
        request.emit("abort");
        request.emit("close");
      } else {
        request.emit("error", error);
      }
    }
  };

  return Object.assign(request, {
    /**
     * Stops the request. One aborted before its response fails its fetch,
     * which says so; one aborted mid-body says so here, as Node's does.
     */
    abort: () => {
      abort.abort();
      if (
        message !== undefined &&
        !message.readableEnded &&
        !message.destroyed
      ) {
        message.emit("aborted");
        message.destroy();
        process.nextTick(() => {
          request.emit("abort");
          request.emit("close");
        });
      }
    },
    chunkedEncoding: false,
    end: (
      chunk?: string | Uint8Array | Done,
      encoding?: string | Done,
      callback?: Done,
    ) => {
      if (chunk !== undefined && typeof chunk !== "function") {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
      }
      if (!ended) {
        ended = true;
        request.emit("finish");
        void send();
      }
      doneIn(chunk, encoding, callback)?.();
      return request;
    },
    followRedirect: () => {
      follows = true;
    },
    getHeader: (name: string) => headers.get(name) ?? undefined,
    getUploadProgress: () => ({
      active: ended,
      current: 0,
      started: ended,
      total: 0,
    }),
    removeHeader: (name: string) => {
      headers.delete(name);
    },
    setHeader: (name: string, value: string) => {
      headers.set(name, value);
    },
    write: (
      chunk: string | Uint8Array,
      encoding?: string | Done,
      callback?: Done,
    ) => {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
      doneIn(encoding, callback)?.();
      return true;
    },
  });
};

type Done = () => void;

/** The callback a Writable's `write` or `end` was given, in any place. */
const doneIn = (
  ...given: readonly (string | Uint8Array | Done | undefined)[]
) => given.find((each) => typeof each === "function");

/** Electron's headers of a redirect: each name's values. */
const valuesByName = (headers: Headers): Record<string, string[]> =>
  Object.fromEntries(
    [...headers.entries()].map(([name, value]) => [
      name,
      name === "set-cookie" ? headers.getSetCookie() : [value],
    ]),
  );

/**
 * What `go` gives past a proxy that asks who it is: each time it does, a
 * `login` listener signs the session in to it. Without one, or a user name,
 * the proxy's own answer or failure stands, as in Electron.
 */
const pastProxy = async (
  request: EventEmitter,
  go: () => Promise<Response>,
): Promise<Response> => {
  let failure: Error | undefined;
  const response = await go().catch((error: Error) => {
    failure = error;
    return undefined;
  });
  const asked = proxyChallengeOf((response ?? failure) as Response | Error);
  const signIn =
    asked === undefined
      ? undefined
      : await askToSignIn(request, asked.challenge, {
          host: asked.proxy.host,
          isProxy: true,
          port: asked.proxy.port,
        });
  if (asked !== undefined && signIn !== undefined) {
    await response?.body?.cancel();
    asked.signIn(signIn);
    return pastProxy(request, go);
  } else if (response === undefined) {
    throw failure;
  } else {
    return response;
  }
};

/** The `Authorization` for the site at `url`, when `response` asks for one. */
const signInToSite = async (
  request: EventEmitter,
  url: string,
  response: Response,
): Promise<string | undefined> => {
  const challenge = response.headers.get("www-authenticate");
  if (response.status !== 401 || challenge === null) {
    return undefined;
  }
  const { hostname, port, protocol } = new URL(url);
  return await askToSignIn(request, challenge, {
    host: hostname,
    isProxy: false,
    port: port === "" ? defaultPort(protocol) : Number(port),
  });
};

/**
 * The credentials a `login` listener's callback signs in to `server` with,
 * which sent `challenge`; nothing when nothing listens or the callback gives no
 * user name, and the response stands, as in Electron.
 */
const askToSignIn = async (
  request: EventEmitter,
  challenge: string,
  server: {
    readonly host: string;
    readonly isProxy: boolean;
    readonly port: number;
  },
): Promise<string | undefined> => {
  if (request.listenerCount("login") === 0) {
    return undefined;
  }
  const scheme = (challenge.split(/\s/, 1)[0] ?? "").toLowerCase();
  const credentials = await new Promise<[string, string] | undefined>(
    (resolve) => {
      request.emit(
        "login",
        {
          ...server,
          realm: /realm="([^"]*)"/i.exec(challenge)?.[1] ?? "",
          scheme,
        },
        (username?: string, password?: string) => {
          resolve(
            username === undefined ? undefined : [username, password ?? ""],
          );
        },
      );
    },
  );
  if (credentials === undefined) {
    return undefined;
  } else if (scheme === "basic") {
    return `Basic ${Buffer.from(credentials.join(":")).toString("base64")}`;
  } else {
    throw new Error(
      `net.request signs in with Basic only on Domicile, and ${server.host} asks for ${scheme}`,
    );
  }
};

const defaultPort = (protocol: string) => (protocol === "https:" ? 443 : 80);

/**
 * Electron's `net`, whose `WebSocket` is the host's (see web-socket.ts). A
 * utility process has no `sessions`.
 */
export const createNet = <W>(
  networkOf: NetworkOf,
  WebSocket: W,
  sessions?: Sessions,
) => ({
  fetch: async (input: string | URL | Request, init?: RequestInit) => {
    const asked = input instanceof URL ? input.href : input;
    return sessions === undefined
      ? await fetchWithFiles(networkOf(undefined), asked, init)
      : await sendAs(sessions.defaultSession, asked, init);
  },
  isOnline: () => isOnline(),
  get online() {
    return isOnline();
  },
  request: (options: string | RequestOptions, heard?: Heard) =>
    clientRequest(networkOf, options, heard, sessions),
  resolveHost: async (host: string, _options?: unknown) => {
    const addresses = await lookup(host, { all: true });
    return {
      endpoints: addresses.map(({ address, family }) => ({
        address,
        family: family === 6 ? ("ipv6" as const) : ("ipv4" as const),
      })),
    };
  },
  WebSocket,
});
