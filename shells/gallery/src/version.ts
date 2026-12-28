// A shell's released versions, by their three numbers. Previews aren't listed.

const RELEASE = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;

export const isRelease = (version: string): boolean => RELEASE.test(version);

/** Orders releases, oldest first. */
export const compareVersions = (a: string, b: string): number => {
  const theirs = b.split(".").map(Number);
  return (
    a
      .split(".")
      .map((part, index) => Number(part) - (theirs[index] ?? 0))
      .find((difference) => difference !== 0) ?? 0
  );
};
