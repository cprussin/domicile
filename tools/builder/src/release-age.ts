// Has bun install only versions that have been out for a while.

const SECONDS_A_DAY = 24 * 60 * 60;

/** A package asked for at one version, such as `@me/shell@2.5.0`. */
const AT_A_VERSION = /^((?:@[\w.-]+\/)?[\w.-]+)@\d+\.\d+\.\d+[\w.+-]*$/;

/**
 * The `bunfig.toml` of a project that installs `spec`, at versions at least
 * `wait` days old. A version the user names is theirs to choose, but not the
 * versions of the packages it brings.
 */
export const ageSettings = (
  spec: string,
  wait: number | undefined,
): string | undefined => {
  const named = packageAtVersion(spec);
  return wait === undefined
    ? undefined
    : [
        "[install]",
        `minimumReleaseAge = ${wait * SECONDS_A_DAY}`,
        `minimumReleaseAgeExcludes = ${JSON.stringify(named === undefined ? [] : [named])}`,
        "",
      ].join("\n");
};

/** The package that `spec` asks for at one version, or `undefined`. */
export const packageAtVersion = (spec: string): string | undefined =>
  AT_A_VERSION.exec(spec)?.[1];

/** Whether `spec` asks for a package at one version. */
export const namesVersion = (spec: string): boolean =>
  packageAtVersion(spec) !== undefined;

/** Whether `failure` is bun finding only versions that are too new. */
export const isTooNew = (failure: unknown): boolean =>
  String(failure).includes("minimum-release-age");
