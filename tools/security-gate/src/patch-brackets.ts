/**
 * Whether a patch's hunk moves lines it doesn't change into or out of a C++
 * scope. A run of added lines is a fragment, so its own brackets rarely
 * balance; the hunk's old and new sides are compared instead.
 */
import type { Lexed } from "./lexed-cpp";
import { lexedTo } from "./lexed-cpp";

export enum LineChange {
  Added,
  Removed,
  None,
}

/** One line of a hunk, without its `+`, `-` or space. */
export type HunkLine = {
  readonly change: LineChange;
  readonly text: string;
};

/**
 * Whether `hunk` leaves a bracket open or closes one its old side didn't, or
 * puts a line it doesn't change in another scope. A hunk that adds nothing
 * is no concern: nothing it holds is new. It is read from plain code: from
 * inside a comment its lines would close, the rest of it reads the same.
 */
export const rescopes = (hunk: readonly HunkLine[]): boolean => {
  const was = start();
  const is = start();
  const moves = hunk.some(({ change, text }) => {
    // A line of only closing brackets declares nothing.
    const declares =
      change === LineChange.None && !/^[\s{}()[\];,]*$/u.test(text);
    const scopes = /^\s*#/u.test(text) ? scopesOf : looselyScopesOf;
    const moved = declares && scopes(was) !== scopes(is);
    if (change !== LineChange.Added) {
      advance(was, text);
    }
    if (change !== LineChange.Removed) {
      advance(is, text);
    }
    return moved;
  });
  return (
    hunk.some(({ change }) => change === LineChange.Added) &&
    (moves ||
      balance(was) !== balance(is) ||
      looselyScopesOf(was) !== looselyScopesOf(is))
  );
};

enum OpenedKind {
  /** A statement's block (`if (x) {`). */
  Statement,
  /** A scope that holds declarations, by its own text (`namespace m {`). */
  Scope,
  /** Any other braces: a function's body, a lambda's, an initializer. */
  Braces,
  Paren,
  Square,
}

/** What an open bracket opens. */
const Opened = {
  Braces: () => ({ kind: OpenedKind.Braces as const }),
  Paren: () => ({ kind: OpenedKind.Paren as const }),
  Scope: (head: string) => ({ head, kind: OpenedKind.Scope as const }),
  Square: () => ({ kind: OpenedKind.Square as const }),
  Statement: () => ({ kind: OpenedKind.Statement as const }),
};

type Opened = ReturnType<(typeof Opened)[keyof typeof Opened]>;

/** Where one side's brackets stand: what closed unseen, then what is open. */
type Side = {
  readonly closed: string[];
  readonly open: { readonly opened: Opened; readonly outer: string }[];
  /** The code since the last statement or block began or ended. */
  head: string;
  /** Whether the start of `head` is above the hunk. */
  cut: boolean;
  state: Lexed;
};

const start = (): Side => ({
  closed: [],
  cut: true,
  head: "",
  open: [],
  state: { in: "code" },
});

/** The scopes a line under `side` is in, as the hunk shows them. */
const scopesOf = ({ closed, open }: Side): string =>
  [...closed, ...open.map(({ opened }) => nameOf(opened))].join("\n");

/**
 * The same, but for what moves no declaration to a scope of another kind: a
 * statement's block added or taken away, and a function ended for another to
 * begin (`}`, then `void Next() {`).
 */
const looselyScopesOf = ({ closed, open }: Side): string =>
  open
    .reduce<readonly string[]>((scopes, { opened }) => {
      if (opened.kind === OpenedKind.Statement) {
        return scopes;
      } else if (opened.kind === OpenedKind.Braces && scopes.at(-1) === "}") {
        return scopes.slice(0, -1);
      } else {
        return [...scopes, nameOf(opened)];
      }
    }, closed)
    .join("\n");

/** How many more of each bracket `side` opens than it closes. */
const balance = ({ closed, open }: Side): string =>
  ["{", "(", "["]
    .map(
      (bracket) =>
        open.filter(({ opened }) => bracketOf(opened) === bracket).length -
        closed.filter((char) => CLOSES[char] === bracket).length,
    )
    .join(" ");

/** Reads `line` on to `side`. */
const advance = (side: Side, line: string): void => {
  side.state = lexedTo(`${line}\n`, side.state, (char) => {
    if (char === "{") {
      side.open.push({ opened: braces(side), outer: side.head });
      side.head = "";
      side.cut = false;
    } else if (char === "(" || char === "[") {
      side.open.push({
        opened: char === "(" ? Opened.Paren() : Opened.Square(),
        outer: side.head,
      });
      side.head = "";
    } else if (char in CLOSES) {
      close(side, char);
    } else if (char === ";" && !inCall(side)) {
      side.head = "";
      side.cut = false;
    } else if (char === "," && inCall(side)) {
      side.head = "";
    } else {
      side.head += char;
    }
  });
};

const close = (side: Side, char: string): void => {
  const closing = side.open.at(-1);
  const outer =
    closing !== undefined && bracketOf(closing.opened) === CLOSES[char]
      ? closing.outer
      : undefined;
  if (outer === undefined) {
    side.closed.push(char);
  } else {
    side.open.pop();
  }
  if (char === "}" && (outer === undefined || !inCall(side))) {
    side.head = "";
    side.cut = false;
  } else {
    // A lambda's or initializer's end goes on with the call around it.
    side.head =
      outer === undefined ? side.head + char : `${outer}${CLOSES[char]}${char}`;
  }
};

const inCall = ({ open }: Side): boolean => {
  const kind = open.at(-1)?.opened.kind;
  return kind === OpenedKind.Paren || kind === OpenedKind.Square;
};

const SCOPE = /\b(?:class|struct|union|enum|extern|export|asm)\b/u;

/** How a function's head ends, whatever its result or parameters name. */
const FUNCTION = /\)(?:\s*(?:const|noexcept|override|final))*$/u;

const STATEMENT =
  /^(?:(?:if|else|for|while|do|switch|try|catch)\b|(?:case\b.*|default\s*):$|$)/u;

/** What a `{` after `side`'s head opens. */
const braces = ({ cut, head }: Side): Opened => {
  const text = head
    .replace(/^[ \t]*#.*$/gmu, "")
    .replace(/\s+/gu, " ")
    .trim();
  if (
    /\bnamespace\b/u.test(text) ||
    (SCOPE.test(text) && !FUNCTION.test(text))
  ) {
    // Without an access label before it or the bases after it.
    return Opened.Scope(
      text
        .replace(/^(?:(?:public|protected|private)\s*:(?!:)\s*)+/u, "")
        .replace(/\s*(?<!:):(?!:).*$/u, ""),
    );
  } else if (STATEMENT.test(text) && !(cut && text === "")) {
    return Opened.Statement();
  } else if (cut || /[)\]=]|->/u.test(text)) {
    return Opened.Braces();
  } else {
    // `NS {`: what the name opens is a macro's to say.
    return Opened.Scope(text);
  }
};

const CLOSES: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

const bracketOf = ({ kind }: Opened): string => {
  switch (kind) {
    case OpenedKind.Paren:
      return "(";
    case OpenedKind.Square:
      return "[";
    case OpenedKind.Braces:
    case OpenedKind.Scope:
    case OpenedKind.Statement:
      return "{";
  }
};

const nameOf = (opened: Opened): string =>
  opened.kind === OpenedKind.Scope
    ? opened.head
    : `${OpenedKind[opened.kind]} ${bracketOf(opened)}`;
