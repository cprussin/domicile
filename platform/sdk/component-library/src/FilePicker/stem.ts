/**
 * Where a file name's stem ends: before its last extension, or before `.tar.gz`
 * and the like. A leading dot starts a hidden name, not an extension.
 */
export const stemEnd = (name: string): number => {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) {
    return name.length;
  } else {
    return name.slice(0, dot).endsWith(".tar") && dot > ".tar".length
      ? dot - ".tar".length
      : dot;
  }
};
