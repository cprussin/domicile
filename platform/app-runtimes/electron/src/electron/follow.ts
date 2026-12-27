// `fetch` for the app's own requests, following redirects itself: each may set
// cookies the next one needs, and take another proxy.

import type { Network } from "./network.ts";
import { headersToDrop, MAX_REDIRECTS, redirectOf } from "./redirects.ts";

/**
 * Whose cookies a request goes with, and who keeps the ones it is given. `from`
 * is what redirected to `url`.
 */
export type Cookies = {
  readonly header: (
    url: string,
    from: readonly string[],
  ) => Promise<string | undefined>;
  readonly keep: (
    url: string,
    from: readonly string[],
    response: Response,
  ) => Promise<void>;
};

/** `fetch(input, init)`, with the cookies `cookiesOf` its request gives. */
export const fetchFollowing = (
  network: Network,
  input: string | Request,
  init?: RequestInit,
  cookiesOf?: (request: Request) => Cookies,
): Promise<Response> => {
  const asked =
    typeof input === "string"
      ? new Request(input, init)
      : new Request(input, init);
  const cookies = cookiesOf?.(asked);
  /** The response to `request`; `kept` is its body, for a redirect. */
  const at = async (
    request: Request,
    kept: KeptBody | undefined,
    from: readonly string[],
  ): Promise<Response> => {
    const { method, url } = request;
    // The app's own, for the next: each reads the session's cookies again.
    const headers = new Headers(request.headers);
    const cookie = headers.has("cookie")
      ? undefined
      : await cookies?.header(url, from);
    if (cookie !== undefined) {
      request.headers.set("cookie", cookie);
    }
    const response = await network.fetch(request, {
      redirect: asked.redirect === "error" ? "error" : "manual",
    });
    await cookies?.keep(url, from, response);
    const hop = { body: kept, method, url };
    const next =
      asked.redirect === "follow" ? redirectOf(hop, response) : undefined;
    if (next === undefined) {
      if (from.length > 0) {
        Object.defineProperty(response, "redirected", { value: true });
      }
      return response;
    } else if (from.length === MAX_REDIRECTS) {
      throw new Error("net::ERR_TOO_MANY_REDIRECTS");
    } else if (next.body === "streamed") {
      throw new Error(
        `${url} redirects a streamed body, which can't be sent again`,
      );
    } else {
      await response.body?.cancel();
      for (const name of headersToDrop(hop, next)) {
        headers.delete(name);
      }
      return await at(
        new Request(next.url, {
          body: await next.body?.clone().arrayBuffer(),
          headers,
          method: next.method,
          signal: asked.signal,
        }),
        next.body,
        [...from, url],
      );
    }
  };
  return at(asked, bodyKept(asked, init), []);
};

/** A request's body, as a copy of the request, or one that is sent only once. */
type KeptBody = ReturnType<Request["clone"]> | "streamed";

/** `request`'s body, to send again. Node takes a stream's only with a `duplex`. */
const bodyKept = (
  request: Request,
  init: RequestInit | undefined,
): KeptBody | undefined => {
  if (request.body === null) {
    return undefined;
  } else {
    return init !== undefined && "duplex" in init
      ? "streamed"
      : request.clone();
  }
};
