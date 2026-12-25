// Interprets a typed line as a site or a search.
//
// A line is a site only when that is certain: an explicit scheme, a host under
// a real TLD or a name of this network's, `localhost` or an IP address.
// Everything else is a search.
//
// The launcher and the browser address bar share this so they agree on what
// input like `localhost:5173` means.

import { searchUrl } from "./search";
import { TLDS } from "./tlds";

/** What a typed line turns out to be. */
export enum TypedAddressKind {
  Site,
  Search,
}

export const TypedAddress = {
  /**
   * Words and their search URL. `query` is kept so the address bar can show
   * "Search for …" without unescaping the URL.
   */
  Search: (query: string, url: string) => ({
    kind: TypedAddressKind.Search as const,
    query,
    url,
  }),
  /** An explicit scheme, or a host. */
  Site: (url: string) => ({ kind: TypedAddressKind.Site as const, url }),
};

export type TypedAddress = ReturnType<
  (typeof TypedAddress)[keyof typeof TypedAddress]
>;

/**
 * What `typed` means, or `undefined` for an empty line.
 *
 * Enter on an empty box does nothing rather than search for nothing.
 */
export const typedAddress = (typed: string): TypedAddress | undefined => {
  const query = typed.trim();
  // For this computer, this network and IP addresses, as Chrome does: what
  // answers there seldom has a certificate.
  const overHttp = `http://${query}`;
  if (query === "") {
    return undefined;
  } else if (hasScheme(query)) {
    return TypedAddress.Site(query);
  } else if (isLocalOrNumeric(hostOf(query)) && URL.canParse(overHttp)) {
    return TypedAddress.Site(overHttp);
  } else if (isDomain(hostOf(query))) {
    // https, not http: do not make the insecure guess for the user.
    return TypedAddress.Site(`https://${query}`);
  } else {
    return TypedAddress.Search(query, searchUrl(query));
  }
};

/**
 * Schemes typed without `//`, such as `about:blank`.
 *
 * A fixed list, because without `//` a colon usually just means words:
 * `note:to self` and `ratio 16:9` are searches. `domicile:` serves this
 * desktop's own shell.
 */
const BARE_SCHEMES: readonly string[] = [
  "about",
  "data",
  "domicile",
  "mailto",
  "view-source",
];

/** Whether `typed` starts with an explicit scheme. */
const hasScheme = (typed: string): boolean =>
  /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ||
  BARE_SCHEMES.some((scheme) => typed.toLowerCase().startsWith(`${scheme}:`));

/**
 * A hostname's characters. Marks are the vowel signs and accents of scripts
 * such as Hindi and Thai. Join controls, the zero-width joiner and non-joiner,
 * shape letters in Sinhala and Persian.
 */
const HOST = /^[\p{L}\p{M}\p{N}\p{Join_Control}._-]+$/u;

/** A line's host, if only a port, path, query or fragment follows it. */
const LEADING_HOST = /^(\[[\da-f:.]+\]|[^[/:?#]+)(?::\d*)?(?:[/?#]|$)/i;

/** Four numbers up to 255, as in `192.168.1.1`. */
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/;

/** A TLD in the ASCII form of its other script, as in `xn--p1ai`. */
const PUNYCODE_TLD = /^xn--[a-z\d-]+$/i;

/**
 * The host `typed` starts with, if only a port, path, query or fragment
 * follows it, or else the empty string.
 */
const hostOf = (typed: string): string => LEADING_HOST.exec(typed)?.[1] ?? "";

/**
 * What a name on this computer or network ends in. Reserved, so not TLDs:
 * `.local` is what a printer or Home Assistant answers to, and `.localhost`
 * and `.test` are for development.
 */
const LOCAL_NAME =
  /^(?:.+\.)?localhost$|^.+\.(?:local|internal|test|home\.arpa)$/i;

/** Whether `host` is a name of this computer or network, or an IP address. */
const isLocalOrNumeric = (host: string): boolean =>
  host.startsWith("[") ||
  IPV4.test(host) ||
  (HOST.test(host) && LOCAL_NAME.test(host));

/**
 * Whether `host` is a name under a real TLD.
 *
 * It must be all {@link HOST} characters. Anything else is a search: a space
 * means words, and a URL reads `@` as ending a login, so `@prussin.net` would
 * load prussin.net.
 */
const isDomain = (host: string): boolean => {
  const tld = host.split(".").at(-1) ?? "";
  return (
    HOST.test(host) &&
    host.includes(".") &&
    (TLDS.has(tld.toLowerCase()) || PUNYCODE_TLD.test(tld))
  );
};
