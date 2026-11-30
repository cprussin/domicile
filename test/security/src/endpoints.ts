/**
 * The network addresses shipped code names. endpoints.json lists every one,
 * with the packages that name it; the gate holds a change that names one the
 * list lacks, so each new destination is a short policy diff to approve.
 *
 * An endpoint is a URL with its query and fragment dropped and each
 * interpolation (`${…}`, `{…}`, `%NAME%`) written `{}`. Hosts reserved for
 * tests and documentation (RFC 2606, RFC 6761) and loopback are not
 * endpoints: nothing leaves the machine for them.
 */
import type { AddedLine } from "./added-line";
import { COMMENT, NOT_SHIPPED, packageOf } from "./capabilities";
import type { Finding } from "./finding";

/** The files read: code, and the markup and styles a page loads. */
export const READ = /\.(?:ts|tsx|js|jsx|mjs|cjs|rs|cc|cpp|h|mm|css|html)$/u;

/** The website: its links run on visitors' browsers, not on a desktop. */
const NOT_DESKTOP = /^site\//u;

const URL_LITERAL = /\b(?:https?|wss?):\/\/[^\s"'`<>()\\,]+/giu;

/** A comment after code: ` // …` or ` /* …`, outside a URL. */
const TRAILING_COMMENT = /\s(?:\/\/|\/\*)\s.*$/u;

const RESERVED =
  /^(?:localhost|\[::1\]|127(?:\.\d+){3}|0\.0\.0\.0|(?:[^.]+\.)*(?:test|example|invalid|localhost)|(?:[^.]+\.)*example\.(?:com|net|org))$/u;

/** `url` as an endpoint, or `undefined` for a host nothing reaches. */
export const endpointOf = (url: string): string | undefined => {
  const endpoint = url
    .replace(/\$\{[^}]*\}?|\{[^}]*\}|%[A-Z_]+%/gu, "{}")
    .replace(/[?#].*$/u, "")
    .replace(/[.:;/]+$/u, "");
  const [, scheme = "", rest = ""] =
    /^([a-z]+):\/\/(.*)$/iu.exec(endpoint) ?? [];
  const slash = rest.indexOf("/");
  const host = (slash === -1 ? rest : rest.slice(0, slash))
    .replace(/:\d+$/u, "")
    .toLowerCase();
  const path = slash === -1 ? "" : rest.slice(slash);
  return host === "" || RESERVED.test(host)
    ? undefined
    : `${scheme.toLowerCase()}://${host}${path}`;
};

/** The endpoints a line of a shipped file names. */
export const endpointsIn = (path: string, line: string): string[] =>
  !READ.test(path) ||
  NOT_DESKTOP.test(path) ||
  NOT_SHIPPED.test(path) ||
  COMMENT.test(line)
    ? []
    : [
        ...new Set(
          [...line.replace(TRAILING_COMMENT, "").matchAll(URL_LITERAL)]
            .map(([url]) => endpointOf(url))
            .filter((endpoint) => endpoint !== undefined),
        ),
      ];

/** endpoints.json: each endpoint, and the packages that name it. */
export type EndpointMap = Readonly<Record<string, readonly string[]>>;

/** The endpoints in `lines` (every line of the tree), as endpoints.json holds them. */
export const endpointMap = (
  lines: readonly AddedLine[],
  roots: readonly string[],
): Record<string, string[]> => {
  const named = new Map<string, Set<string>>();
  for (const { line, path } of lines) {
    for (const endpoint of endpointsIn(path, line)) {
      named.set(
        endpoint,
        (named.get(endpoint) ?? new Set()).add(packageOf(path, roots)),
      );
    }
  }
  return Object.fromEntries(
    [...named]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([endpoint, packages]) => [endpoint, [...packages].sort()]),
  );
};

/** Flags each added line that names an endpoint `listed` lacks for its package. */
export const endpointFindings = (
  added: readonly AddedLine[],
  roots: readonly string[],
  listed: EndpointMap,
): Finding[] => {
  const seen = new Set<string>();
  return added.flatMap(({ line, path }) => {
    const root = packageOf(path, roots);
    return endpointsIn(path, line)
      .filter((endpoint) => !(listed[endpoint] ?? []).includes(root))
      .filter((endpoint) => {
        const key = `${root}\0${endpoint}`;
        const fresh = !seen.has(key);
        seen.add(key);
        return fresh;
      })
      .map((endpoint) => ({
        path,
        rule: "new-endpoint",
        why: `${root} names ${endpoint}, which endpoints.json does not list for it.`,
      }));
  });
};
