// Fetching a web page with `curl`. A shell page cannot: other sites do not
// allow its origin to read their answers.

import { None, Ok, Some } from "@cprussin/option-result";
import type { AppsDesktop } from "./apps-desktop";

import type { Fetch, Page } from "./favicon";

/** Seconds a site may take. Lookups run one at a time. */
const PATIENCE = "10";

/** The schemes fetched. */
const WEB: ReadonlySet<string> = new Set(["http:", "https:"]);

/** A browser's user agent, since some sites serve other clients a different page. */
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

/** What fetching calls. */
export type PagesDesktop = Pick<AppsDesktop, "processes">;

/**
 * Fetches with the `curl` on the desktop's `PATH`, following redirects. Sends
 * no cookies. Only http and https, redirects included: a page's icon address
 * is the page's to pick, and `file:` or another scheme would let it read
 * what curl can. Another scheme, a site that does not answer and one that
 * answers with an error are nothing.
 */
export const curlFetch =
  (domicile: PagesDesktop): Fetch =>
  async (address) => {
    const { href: url, protocol } = new URL(address);
    return WEB.has(protocol) ? await fetched(domicile, url) : Ok(None<Page>());
  };

const fetched = async (
  domicile: PagesDesktop,
  url: string,
): ReturnType<Fetch> =>
  (
    await domicile.processes.spawn([
      "curl",
      "--silent",
      "--fail",
      "--location",
      // Braces and brackets are the address's own, not curl's lists.
      "--globoff",
      "--proto",
      "=http,https",
      "--proto-redir",
      "=http,https",
      "--max-time",
      PATIENCE,
      "--user-agent",
      USER_AGENT,
      // After the body, on stderr: where it landed, then its type.
      "--write-out",
      "%{stderr}%{url_effective}\n%{content_type}",
      "--",
      url,
    ])
  ).andThenAsync(async (curl) => {
    const [body, written, exited] = await Promise.all([
      new Response(curl.stdout).arrayBuffer(),
      new Response(curl.stderr).text(),
      curl.exited,
    ]);
    return exited.map(({ code }) => {
      const [landed = url, contentType = ""] = written.split("\n");
      const page: Page = {
        body: new Uint8Array(body),
        contentType: contentType === "" ? undefined : contentType,
        url: landed,
      };
      return code === 0 ? Some(page) : None<Page>();
    });
  });
