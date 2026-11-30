/**
 * The network addresses shipped code names. The network policy,
 * platform/core/network-policy/endpoints.json, lists every one with what it
 * is for, the packages that name it and why; the gate holds a change that
 * names one the list lacks, so each new destination is a short policy diff to
 * approve. The engine's choke point enforces the same file's `fetched` entries
 * at run time.
 *
 * An endpoint is a URL with its query and fragment dropped and each
 * interpolation (`${…}`, `{…}`, `%NAME%`) written `{}`. Hosts reserved for
 * tests and documentation (RFC 2606, RFC 6761) and loopback are not
 * endpoints: nothing leaves the machine for them.
 */
import type { AddedLine } from "./added-line";
import { COMMENT, NOT_SHIPPED, packageOf } from "./capabilities";
import type { KINDS } from "./endpoints-file";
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

/**
 * Whether `endpoint`'s host is built at run time (`https://{}/mcp`), so it
 * stands for any host at all. Those are listed by file rather than by package,
 * each file with its own kind, reason and number of uses, because one such
 * endpoint is a different thing in each place that builds it.
 */
export const anyHost = (endpoint: string): boolean =>
  /^[a-z]+:\/\/[^/]*\{\}/u.test(endpoint);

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

/** What a desktop does with an endpoint, written by hand: see `KINDS`. */
type Kind = (typeof KINDS)[number] | "";

/** One entry of endpoints.json for an endpoint with a fixed host. */
export type FixedEndpoint = {
  readonly kind: Kind;
  readonly packages: readonly string[];
  /** What it is for, written by hand: what reaches it, and what it carries. */
  readonly why: string;
};

/** One file's use of an endpoint whose host is built at run time. */
export type FileUse = {
  readonly kind: Kind;
  /** How many lines of the file name it. Generated. */
  readonly uses: number;
  readonly why: string;
};

/** One entry of endpoints.json for an endpoint whose host is built at run time. */
export type AnyHostEndpoint = {
  readonly files: Readonly<Record<string, FileUse>>;
};

/** One entry of endpoints.json. */
export type Endpoint = FixedEndpoint | AnyHostEndpoint;

/** endpoints.json: each endpoint, where it is named, what it is and why. */
export type EndpointMap = Readonly<Record<string, Endpoint>>;

const fixed = (entry: Endpoint | undefined): FixedEndpoint | undefined =>
  entry !== undefined && "packages" in entry ? entry : undefined;

const filesOf = (
  entry: Endpoint | undefined,
): Readonly<Record<string, FileUse>> =>
  entry !== undefined && "files" in entry ? entry.files : {};

const byKey = <T>([a]: [string, T], [b]: [string, T]): number =>
  a < b ? -1 : 1;

/**
 * The endpoints in `lines` (every line of the tree), as endpoints.json holds
 * them, with each `kind` and `why` taken from `listed`. A new endpoint's are
 * empty, which the tree test refuses until someone writes them.
 */
export const endpointMap = (
  lines: readonly AddedLine[],
  roots: readonly string[],
  listed: EndpointMap = {},
): Record<string, Endpoint> => {
  const named = new Map<string, Set<string>>();
  const uses = new Map<string, Map<string, number>>();
  for (const { line, path } of lines) {
    for (const endpoint of endpointsIn(path, line)) {
      named.set(
        endpoint,
        (named.get(endpoint) ?? new Set()).add(packageOf(path, roots)),
      );
      if (anyHost(endpoint)) {
        const files = uses.get(endpoint) ?? new Map<string, number>();
        uses.set(endpoint, files.set(path, (files.get(path) ?? 0) + 1));
      }
    }
  }
  return Object.fromEntries(
    [...named].sort(byKey).map(([endpoint, packages]): [string, Endpoint] => {
      const files = uses.get(endpoint);
      if (files === undefined) {
        const was = fixed(listed[endpoint]);
        return [
          endpoint,
          {
            kind: was?.kind ?? "",
            packages: [...packages].sort(),
            why: was?.why ?? "",
          },
        ];
      } else {
        const was = filesOf(listed[endpoint]);
        return [
          endpoint,
          {
            files: Object.fromEntries(
              [...files].sort(byKey).map(([path, count]) => [
                path,
                {
                  kind: was[path]?.kind ?? "",
                  uses: count,
                  why: was[path]?.why ?? "",
                },
              ]),
            ),
          },
        ];
      }
    }),
  );
};

/**
 * Flags each added line that names an endpoint `listed` lacks for its package,
 * or, for one whose host is built at run time, for its file. A further use in
 * a file already listed changes that file's `uses` in the policy, which is
 * itself a sensitive path, and the tree test holds the counts to the code.
 */
export const endpointFindings = (
  added: readonly AddedLine[],
  roots: readonly string[],
  listed: EndpointMap,
): Finding[] => {
  const seen = new Set<string>();
  return added.flatMap(({ line, path }) => {
    const root = packageOf(path, roots);
    return endpointsIn(path, line)
      .filter((endpoint) =>
        anyHost(endpoint)
          ? filesOf(listed[endpoint])[path] === undefined
          : !(fixed(listed[endpoint])?.packages ?? []).includes(root),
      )
      .filter((endpoint) => {
        const key = `${anyHost(endpoint) ? path : root}\0${endpoint}`;
        const fresh = !seen.has(key);
        seen.add(key);
        return fresh;
      })
      .map((endpoint) => ({
        path,
        rule: "new-endpoint",
        why: anyHost(endpoint)
          ? `${path} names ${endpoint}, which can reach any host, and the network policy does not list that file for it.`
          : `${root} names ${endpoint}, which the network policy does not list for it.`,
      }));
  });
};
