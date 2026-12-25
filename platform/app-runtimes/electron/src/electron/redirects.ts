// The redirects of the app's requests from the main process, followed here
// rather than by fetch, which would keep each one's cookies from the session
// and the redirect itself from the app.

/** One request of the chain a redirect makes, with a body of `Body`'s kind. */
export type Hop<Body> = {
  readonly body: Body | undefined;
  readonly method: string;
  readonly url: string;
};

/** The statuses that redirect, and how many of them one request follows: fetch's. */
const REDIRECTS: readonly number[] = [301, 302, 303, 307, 308];
export const MAX_REDIRECTS = 20;

/**
 * Where `response` redirects `hop`, or none. Its method and body are what
 * fetch sends on. Throws for one to what isn't HTTP, which fetch would read
 * when asked for it by itself.
 */
export const redirectOf = <Body>(
  hop: Hop<Body>,
  { headers, status }: Response,
): Hop<Body> | undefined => {
  const location = headers.get("location");
  if (location === null || !REDIRECTS.includes(status)) {
    return undefined;
  } else {
    const { href: url, protocol } = new URL(location, hop.url);
    if (protocol === "http:" || protocol === "https:") {
      const method = hop.method.toUpperCase();
      const becomesGet =
        status === 303
          ? method !== "GET" && method !== "HEAD"
          : (status === 301 || status === 302) && method === "POST";
      return becomesGet
        ? { body: undefined, method: "GET", url }
        : { ...hop, url };
    } else {
      throw new Error("net::ERR_UNSAFE_REDIRECT");
    }
  }
};

/** The headers fetch drops as a redirect takes `from` to `to`. */
export const headersToDrop = <Body>(from: Hop<Body>, to: Hop<Body>) => [
  ...(new URL(from.url).origin === new URL(to.url).origin
    ? []
    : ["authorization", "cookie", "host", "proxy-authorization"]),
  ...(from.method === to.method
    ? []
    : [
        "content-encoding",
        "content-language",
        "content-length",
        "content-location",
        "content-type",
      ]),
];
