/**
 * Chromium's directories of code that talks to servers, from the source root:
 * its network stack, Google's APIs, and the sync, crash, metrics, update,
 * Safe Browsing, variations and sign-in code built on them, with the
 * browser's own wrappers (`chrome/browser/net`'s `SystemNetworkContextManager`
 * hands out a URL loader factory). A regular expression's source, with no
 * slash after it.
 */
export const NETWORK_DIRECTORIES =
  "(?:net|google_apis|services/network|content/browser/(?:loader|network)|components/(?:sync|crash|metrics|update_client|safe_browsing|variations|signin)|chrome/browser/(?:net|sync|metrics|updates|safe_browsing|signin))";

/** A file in one of `NETWORK_DIRECTORIES`, by its path from the source root. */
export const NETWORK_FILE = new RegExp(`^${NETWORK_DIRECTORIES}/`, "u");

/**
 * A header that reaches the network: any in `NETWORK_DIRECTORIES`, and the
 * content API's storage partitions and URL loaders, which hand out a URL
 * loader factory.
 */
export const NETWORK_HEADER = new RegExp(
  `^(?:${NETWORK_DIRECTORIES}/|content/public/browser/(?:storage_partition|url_loader))`,
  "u",
);

/** A GN label in `NETWORK_DIRECTORIES`, quoted: `"//net"`, `"//net/dns:x"`. */
export const NETWORK_LABEL = new RegExp(`"//${NETWORK_DIRECTORIES}[:/"]`, "gu");
