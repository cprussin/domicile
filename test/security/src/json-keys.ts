/**
 * Whether JSON or JSONC `text` has an object with the same key twice, at any
 * depth. Parsers disagree on which one wins: bun takes the first, while
 * `JSON.parse` and `Bun.JSONC.parse` take the last, so the gate would read
 * a different file than bun installs from. Keys are compared decoded, so
 * `"a"`, `'a'` and `"\u0061"` are the same key. Comments are skipped. Text with an
 * unterminated string or comment throws.
 */
export const hasDuplicateKey = (text: string): boolean => {
  // One entry per open object (its keys so far) or array (`undefined`).
  const open: (Set<string> | undefined)[] = [];
  let keyNext = false;
  let at = 0;
  while (at < text.length) {
    const char = text[at];
    if (char === '"' || char === "'") {
      const end = stringEnd(text, at, char);
      const keys = open.at(-1);
      if (keyNext && keys !== undefined) {
        const key = String(Bun.JSONC.parse(text.slice(at, end)));
        if (keys.has(key)) {
          return true;
        }
        keys.add(key);
        keyNext = false;
      }
      at = end;
      continue;
    }
    if (char === "/" && text[at + 1] === "/") {
      const end = text.indexOf("\n", at);
      at = end === -1 ? text.length : end;
      continue;
    }
    if (char === "/" && text[at + 1] === "*") {
      const end = text.indexOf("*/", at + 2);
      if (end === -1) {
        throw new SyntaxError("Unterminated comment in JSONC");
      }
      at = end + 2;
      continue;
    }
    if (char === "{") {
      open.push(new Set());
      keyNext = true;
    } else if (char === "[") {
      open.push(undefined);
    } else if (char === "}" || char === "]") {
      open.pop();
    } else if (char === ",") {
      keyNext = open.at(-1) !== undefined;
    }
    at += 1;
  }
  return false;
};

/** The offset just past the string, quoted by `quote`, that starts at `start`. */
const stringEnd = (text: string, start: number, quote: string): number => {
  for (let at = start + 1; at < text.length; at += 1) {
    if (text[at] === "\\") {
      at += 1;
    } else if (text[at] === quote) {
      return at + 1;
    }
  }
  throw new SyntaxError("Unterminated string in JSON");
};
