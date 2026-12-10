import { posix } from "node:path";

/**
 * Chromium's directories of code that talks to servers, from the source root:
 * its network stack, Google's APIs, and the sync, crash, metrics, update,
 * Safe Browsing, variations and sign-in code built on them, with the
 * browser's own wrappers (`chrome/browser/net`'s `SystemNetworkContextManager`
 * hands out a URL loader factory). A regular expression's source, with no
 * slash after it.
 */
export const NETWORK_DIRECTORIES =
  "(?:net|google_apis|services/network|content/browser/(?:loader|network)|components/(?:sync|crash|metrics|metrics_services_manager|ukm|update_client|component_updater|safe_browsing|variations|signin|gcm_driver|invalidation|network_time|image_fetcher)|chrome/browser/(?:net|sync|metrics|updates|safe_browsing|signin))";

/** A file in one of `NETWORK_DIRECTORIES`, by its path from the source root. */
export const NETWORK_FILE = new RegExp(`^${NETWORK_DIRECTORIES}/`, "u");

/**
 * A header that reaches the network: any in `NETWORK_DIRECTORIES`, and the
 * content API's storage partitions, URL loaders and network service, which
 * hand out a URL loader factory or the network service itself.
 */
const NETWORK_HEADER = new RegExp(
  `^(?:${NETWORK_DIRECTORIES}/|content/public/browser/(?:storage_partition|url_loader|network_service_instance))`,
  "u",
);

/** A directory in `NETWORK_DIRECTORIES`, or a file or directory in one. */
const NETWORK_DIRECTORY = new RegExp(`^${NETWORK_DIRECTORIES}(?:/|$)`, "u");

/**
 * Where a file of the repository's sits in Chromium's tree: the engine's
 * own sources are copied in from `platform/core/engine/src/`, and a patch's
 * target is already a Chromium path.
 */
const inChromium = (path: string): string =>
  path.replace(/^(?:.*\/)?platform\/core\/engine\/src\//u, "");

/**
 * `path` with its `.`, `..` and repeated slashes resolved, from Chromium's
 * root; `undefined` when a `..` climbs out of it.
 */
const resolved = (path: string): string | undefined => {
  const normal = posix.normalize(path).replace(/^\.\//u, "");
  return normal === ".." || normal.startsWith("../") || normal.startsWith("/")
    ? undefined
    : normal;
};

/**
 * Whether a C++ file at `file` reaches the network by including `header`:
 * a quoted include is looked up beside the file first, and both forms then
 * from Chromium's root, so either reading counts. A path that climbs out of
 * the tree both ways counts too, as the reader can't tell where it lands.
 */
export const includesNetwork = (file: string, header: string): boolean => {
  const readings = [
    header,
    posix.join(posix.dirname(inChromium(file)), header),
  ].map(resolved);
  return readings.every((at) => at === undefined)
    ? true
    : readings.some((at) => at !== undefined && NETWORK_HEADER.test(at));
};

/**
 * Whether the GN string `label`, in the build file at `file`, names a target
 * or file in network code: `//net`, `//net/dns:x`, `//net(//toolchain)`, or a
 * label relative to the file's directory (`../net` beside `chrome/browser/x`).
 * One that climbs out of the tree counts too.
 */
export const labelsNetwork = (file: string, label: string): boolean => {
  const target = label.replace(/[(:].*$/su, "");
  const at = resolved(
    target.startsWith("//")
      ? target.slice(2)
      : posix.join(posix.dirname(inChromium(file)), target),
  );
  return at === undefined || NETWORK_DIRECTORY.test(at);
};
