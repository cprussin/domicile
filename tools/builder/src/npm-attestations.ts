// Asks npm what it has signed records of about a version of a package.

/** One slow answer mustn't leave an install waiting for good. */
const PATIENCE = 30_000;

/** npm didn't say whether it has records of a version. */
export class UncheckedError extends Error {}

/** A package's version, as npm names it. */
type Named = { readonly name: string; readonly version: string };

/** npm's records of a version, unread, or `undefined` if it has none. */
export const attestationsOf = async (
  release: Named,
  fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<unknown> => {
  const { name, version } = release;
  const url = `https://registry.npmjs.org/-/npm/v1/attestations/${name.replace("/", "%2f")}@${version}`;
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(PATIENCE),
  }).catch((error: unknown) => {
    throw unchecked(release, "npm can't be reached", error);
  });
  if (response.status === 404) {
    return undefined;
  } else if (response.ok) {
    return response.json().catch((error: unknown) => {
      throw unchecked(release, "npm's answer can't be read", error);
    });
  } else {
    throw unchecked(release, `npm answered ${response.status}`);
  }
};

const unchecked = (
  { name, version }: Named,
  why: string,
  cause?: unknown,
): UncheckedError =>
  new UncheckedError(
    `domicile-builder: can't check who published ${name} ${version}: ${why}. Try again later.`,
    { cause },
  );
