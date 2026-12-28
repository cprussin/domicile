// What fetching an address uses: see
// docs/architecture/RUNTIME-SANDBOX.md#the-shell-page.

import type { Use } from "./check";

/**
 * What `name` uses to fetch `address`, and the address in full.
 *
 * @param origin - The page's own, whose files any package may read.
 */
export const usesOfAddress = (
  address: unknown,
  name: string,
  origin: string,
): { readonly href: string; readonly uses: readonly Use[] } => {
  const { href, protocol } = new URL(String(address), origin);
  if (protocol === "data:" || href.startsWith(origin)) {
    return { href, uses: [] };
  } else if (["blob:", "domicile:"].includes(protocol)) {
    // Bytes another package named, or the user's files.
    return { href, uses: [{ kind: "desktop", name: `${name} ${href}` }] };
  } else {
    return {
      href,
      uses: [
        { kind: "network", name },
        { kind: "endpoint", name: href },
      ],
    };
  }
};
