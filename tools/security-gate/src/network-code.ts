import { posix } from "node:path";

/**
 * Chromium's directories of code that talks to servers, from the source root:
 * its network stack, Google's APIs, and the sync, crash, metrics, update,
 * Safe Browsing, variations and sign-in code built on them, with the
 * browser's own wrappers (`chrome/browser/net`'s `SystemNetworkContextManager`
 * hands out a URL loader factory).
 */
const NETWORK_DIRECTORY_LIST = [
  "net",
  "google_apis",
  "services/network",
  "content/browser/loader",
  "content/browser/network",
  "components/sync",
  "components/crash",
  "components/metrics",
  "components/metrics_services_manager",
  "components/ukm",
  "components/update_client",
  "components/component_updater",
  "components/safe_browsing",
  "components/variations",
  "components/signin",
  "components/gcm_driver",
  "components/invalidation",
  "components/network_time",
  "components/image_fetcher",
  "chrome/browser/net",
  "chrome/browser/sync",
  "chrome/browser/metrics",
  "chrome/browser/updates",
  "chrome/browser/safe_browsing",
  "chrome/browser/signin",
] as const;

/** `NETWORK_DIRECTORY_LIST` as a regular expression's source, with no slash after it. */
const NETWORK_DIRECTORIES = `(?:${NETWORK_DIRECTORY_LIST.join("|")})`;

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
 * Whether a C++ file at `file` reaches the network by including `header`
 * (`quoted` for `"…"`, else `<…>`). A quoted include is looked up beside the
 * file first, and both forms then from Chromium's root, so either reading
 * counts. A path with a `..` in it counts whatever it names: the compiler
 * tries it against every include directory (`third_party/abseil-cpp` and
 * kin), so `../../net/x.h` can land in `net/` from one of those, and no
 * include in the engine or its patches needs one.
 */
export const includesNetwork = (
  file: string,
  header: string,
  quoted: boolean,
): boolean => {
  if (header.split("/").includes("..")) {
    return true;
  }
  const readings = [
    header,
    ...(quoted ? [posix.join(posix.dirname(inChromium(file)), header)] : []),
  ].map(resolved);
  return readings.some((at) => at === undefined || NETWORK_HEADER.test(at));
};

/** GN's built-in output directories, where only generated files land. */
const OUTPUT_DIRECTORIES: ReadonlySet<string> = new Set([
  "root_build_dir",
  "root_gen_dir",
  "root_out_dir",
  "target_gen_dir",
  "target_out_dir",
]);

/**
 * Whether the GN string `label`, in the build file at `file`, names a target
 * or file in network code: `//net`, `//net/dns:x`, `//net:x($toolchain)`, or
 * a label relative to the file's directory (`../net` beside
 * `chrome/browser/x`). GN's `$0xNN` escapes are decoded first. A directory
 * built at build time (`"//n$x"`, `"//net/$x"`) counts when what comes
 * before its first `$` could lead into network code, and one that climbs out
 * of the tree counts too. Best effort for a variable's value, which the
 * reader doesn't follow (`"//components/sync_$x"` with `x = "/../sync"`).
 * `outputs` names the file's own variables that hold an output directory
 * (see `gnOutputVariables`), read like GN's own.
 */
export const labelsNetwork = (
  file: string,
  label: string,
  outputs: ReadonlySet<string> = new Set(),
): boolean => {
  const decoded = label.replace(
    /\$0x([\da-fA-F]{2})/gu,
    (_whole, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)),
  );
  const directory = decoded.replace(/[(:].*$/su, "");
  const variable = /^\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))(?=\/|$)/u.exec(
    directory,
  );
  const name = variable?.[1] ?? variable?.[2];
  const output =
    name !== undefined && (OUTPUT_DIRECTORIES.has(name) || outputs.has(name))
      ? variable
      : null;
  if (output !== null) {
    const rest = directory.slice(output[0].length);
    // GN's output directories, never source: generated files land there,
    // unless a `..` climbs back out (the build directory is inside the
    // source tree) or another variable follows.
    return rest.split("/").includes("..") || rest.includes("$");
  }
  if (directory.startsWith("$") && directory.split("/").includes("..")) {
    // A variable's directory, which the reader doesn't know, then a climb.
    return true;
  }
  if (
    directory.startsWith("$") &&
    !/^\$(?:target_name|\{target_name\})(?:\.\w+)?$/u.test(directory)
  ) {
    // A variable first: its value can be `"//"` or a piece of a network
    // directory's name, which no string read alone names (`"${root}net"`).
    // Only a target's own name, which its invocation spells whole, and a
    // file extension after it pass.
    return true;
  }
  const built = directory.indexOf("$");
  const known = built === -1 ? directory : directory.slice(0, built);
  if (known.startsWith("/") && !known.startsWith("//")) {
    // A path on the build host's disk, which can name the checkout's own
    // network code by where it is.
    return true;
  }
  if (posix.basename(file) !== "BUILD.gn" && !known.startsWith("//")) {
    // Any GN file but a BUILD.gn is read by `import()`, whatever its name
    // (a template's `.gni`, a `.gn`, an args file), and its relative labels
    // resolve against whichever build file imports or invokes it. So one
    // counts if it climbs, or if it could reach a network directory from
    // some directory (`"sync"`, `"browser/net:x"`).
    const segments = known
      .split("/")
      .filter((part) => part !== "." && part !== "");
    if (segments.includes("..")) {
      return true;
    }
    const target = segments.join("/");
    if (target === "") {
      // Only a variable (`"$target_name"`), whose value the reader doesn't
      // follow, as everywhere else.
      return false;
    }
    return NETWORK_DIRECTORY_LIST.some((network) => {
      const parts = network.split("/");
      return parts.some((_part, start) => {
        const tail = parts.slice(start).join("/");
        return (
          target === tail ||
          target.startsWith(`${tail}/`) ||
          (built !== -1 && tail.startsWith(target))
        );
      });
    });
  }
  const joined = known.startsWith("//")
    ? known.slice(2)
    : posix.join(posix.dirname(inChromium(file)), known);
  if (built === -1) {
    const at = resolved(joined);
    return at === undefined || NETWORK_DIRECTORY.test(at);
  }
  // Only a prefix is known: `posix.join` would drop the trailing part of a
  // name (`n` of `//n$x`), so resolve the text as written.
  const at = resolved(joined === "" ? "." : joined);
  const prefix = at === undefined || at === "." ? "" : at;
  return (
    at === undefined ||
    NETWORK_DIRECTORY.test(prefix) ||
    NETWORK_DIRECTORY_LIST.some((network) => network.startsWith(prefix))
  );
};
