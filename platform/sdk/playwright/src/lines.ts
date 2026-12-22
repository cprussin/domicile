import type { Readable } from "node:stream";

/**
 * Hands `heard` each line of `stream`. Not `node:readline`, which also splits
 * on U+2028 and U+2029, and both can sit inside a JSON string.
 */
export const eachLine = (stream: Readable, heard: (line: string) => void) => {
  // Kept in parts, so a picture that comes in hundreds joins once.
  let parts: string[] = [];
  stream.on("data", (text: string) => {
    const [first = "", ...rest] = text.split("\n");
    parts.push(first);
    for (const part of rest) {
      heard(parts.join(""));
      parts = [part];
    }
  });
};
