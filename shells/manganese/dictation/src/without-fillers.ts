/**
 * `said` without its "um"s, and with a word stuttered said once. It changes
 * nothing else, so it can be wrong about little.
 */
export const withoutFillers = (said: string): string =>
  said
    .replaceAll(FILLERS, " ")
    .replaceAll(STUTTERS, "$1")
    .replaceAll(/\s+([,.?!])/g, "$1")
    .replaceAll(/\s+/g, " ")
    .replace(/^[\s,.?!]+/, "")
    .trim()
    .replaceAll(/(^|[.?!]\s+)(\p{Ll})/gu, (start) => start.toUpperCase());

/** With the commas that set them apart. */
const FILLERS = /(?:,\s*)?\b(?:u+m+|u+h+|uhm|erm|er)\b,?\s*/gi;

/** But the words that are said twice on purpose. */
const STUTTERS =
  /\b(?!(?:had|that|very|really|no|yes|bye|ha|so|too|many|much|more)\b)([\p{L}']+)(?:,?\s+\1\b)+/giu;
