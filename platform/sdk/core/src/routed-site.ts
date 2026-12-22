// The site of a desk's browser profiles that routes an address, as the
// engine's `browserSiteFor` matches it, for the tests' desktops.

import type { DomicileBrowserProfile } from "./domicile-host";

/**
 * The most specific of `profiles`' sites that routes `url`: a path over a
 * host, and a host over `*.host`. Undefined for none.
 */
export const routedSite = (
  url: string,
  profiles: readonly DomicileBrowserProfile[],
): string | undefined => {
  const address = webAddress(url);
  if (address === undefined) {
    return undefined;
  } else {
    let best: string | undefined;
    let bestRank: readonly number[] = [];
    for (const { configSites, pinnedSites } of profiles) {
      for (const site of [...pinnedSites, ...configSites]) {
        const ranked = rank(site, address);
        if (ranked !== undefined && moreSpecific(ranked, bestRank)) {
          best = site;
          bestRank = ranked;
        }
      }
    }
    return best;
  }
};

const webAddress = (url: string): URL | undefined => {
  const address = URL.parse(url);
  return address?.protocol === "http:" || address?.protocol === "https:"
    ? address
    : undefined;
};

/** How specific `site` is, part by part, or undefined if it misses `address`. */
const rank = (site: string, address: URL): readonly number[] | undefined => {
  const slash = site.indexOf("/");
  const host = slash === -1 ? site : site.slice(0, slash);
  const path = slash === -1 ? "" : site.slice(slash);
  const wildcard = host.startsWith("*.");
  const parent = wildcard ? host.slice(2) : host;
  const hostMatches = wildcard
    ? address.hostname === parent || address.hostname.endsWith(`.${parent}`)
    : address.hostname === host;
  const pathMatches =
    path === "" ||
    address.pathname === path ||
    address.pathname.startsWith(`${path}/`);
  return hostMatches && pathMatches
    ? [path.split("/").length, wildcard ? 0 : 1, host.length]
    : undefined;
};

/** Whether rank `a` sorts after `b`, part by part. An empty `b` is none. */
const moreSpecific = (a: readonly number[], b: readonly number[]): boolean => {
  for (const [index, part] of a.entries()) {
    const other = b[index];
    if (other === undefined || part !== other) {
      return other === undefined || part > other;
    }
  }
  return false;
};
