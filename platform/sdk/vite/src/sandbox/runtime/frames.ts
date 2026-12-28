// Keeps a dependency from drawing a page of its own. A page's address would
// carry out what the dependency read, and a frame's window has powers the
// sandbox never took.

import type { Unit } from "../attribution";
import type { Check } from "./check";
import type { PageClass } from "./replace";
import {
  kindOf,
  memberNames,
  replaceMethod,
  replaceSetter,
  replaceStatic,
  replaceWith,
} from "./replace";

/** Elements that show another page, run code or move the page they are in. */
const TAGS = [
  "base",
  "embed",
  "fencedframe",
  "frame",
  "iframe",
  "link",
  "meta",
  "object",
  "portal",
  "script",
  "webview",
];
const NAMES_ONE = new RegExp(`(?:^|:)(?:${TAGS.join("|")})$`, "iu");
/** The start tag of one in HTML, or in XML, where a prefix may come first. */
const WRITES_ONE = new RegExp(
  `<(?:[^\\s<>/]*:)?(?:${TAGS.join("|")})(?=[\\s/>]|$)`,
  "iu",
);
/** An entity in XML may write any tag. */
const WRITES_ONE_IN_XML = new RegExp(`${WRITES_ONE.source}|<!DOCTYPE`, "iu");
const SELECTS_ONE = TAGS.join(",");

/**
 * What the shell's own JSX asked for: each tag, and each value given to one.
 * React makes the elements, so its code is what the page sees make them.
 */
export type Asked = Set<string>;

const inJsx = (tag: string, value: string): string => `${tag} ${value}`;

/** Checks and notes one JSX element whose type is `type`. */
export const askInJsx = (
  type: unknown,
  props: unknown,
  asked: Asked,
  who: () => Unit,
  check: Check,
) => {
  if (typeof type === "string" && NAMES_ONE.test(type)) {
    check(who(), { kind: "desktop", name: `<${type}>` });
    asked.add(type);
    for (const value of Object.values(props ?? {})) {
      asked.add(inJsx(type, String(value)));
    }
  }
};

/** Puts the checks on the page. */
export const guardFrames = (asked: Asked, who: () => Unit, check: Check) => {
  const need = (name: string) => {
    check(who(), { kind: "desktop", name });
  };
  guardElements(asked, who, need);
  guardMarkup(need);
  guardAttributes(asked, who, need);
  hideFramePages();
};

/** The calls that make an element, or a class of one, or copy one. */
const guardElements = (
  asked: Asked,
  who: () => Unit,
  need: (name: string) => void,
) => {
  for (const [name, at] of [
    ["createElement", 0],
    ["createElementNS", 1],
  ] as const) {
    replaceMethod(Document, name, (args) => {
      const tag = String(args[at]);
      if (NAMES_ONE.test(tag) && !(asked.has(tag) && who().renderer)) {
        need(`<${tag}>`);
      }
      return args.with(at, tag);
    });
  }
  replaceMethod(DOMImplementation, "createDocument", (args) => {
    // The name of the document's first element: null for none.
    const name = args[1] === null ? null : String(args[1]);
    if (name !== null && NAMES_ONE.test(name)) {
      need(`<${name}>`);
    }
    return args.with(1, name);
  });
  replaceMethod(CustomElementRegistry, "define", (args) => {
    const [name, made, options] = args;
    const tag = (options as ElementDefinitionOptions | undefined)?.extends;
    if (tag === undefined) {
      return [name, made];
    } else {
      // Read once, so the element checked is the one its class makes.
      const known = String(tag);
      if (NAMES_ONE.test(known)) {
        need(`<${known}>`);
      }
      return [name, made, { extends: known }];
    }
  });
  const needToCopy = (node: unknown) => {
    if (holdsOne(node)) {
      need("a copy of a page");
    }
  };
  replaceMethod(Node, "cloneNode", (args, self) => {
    needToCopy(self);
    return args;
  });
  replaceMethod(Document, "importNode", (args) => {
    needToCopy(args[0]);
    return args;
  });
  // Taking contents out copies what the range covers only part of.
  for (const name of ["cloneContents", "extractContents"]) {
    replaceMethod(Range, name, (args, self) => {
      needToCopy((self as Range).commonAncestorContainer);
      return args;
    });
  }
};

const holdsOne = (node: unknown): boolean =>
  (node instanceof Element && NAMES_ONE.test(node.localName)) ||
  ((node instanceof Element ||
    node instanceof Document ||
    node instanceof DocumentFragment) &&
    node.querySelector(SELECTS_ONE) !== null);

/** The calls that read HTML or XML. */
const guardMarkup = (need: (name: string) => void) => {
  const guarded = (name: string, markup: unknown, pattern: RegExp): string => {
    // As the page reads it.
    const text = String(markup ?? "");
    if (pattern.test(text)) {
      need(name);
    }
    return text;
  };
  const pattern = (self: unknown) =>
    (self instanceof Node && self.ownerDocument?.contentType) === "text/html"
      ? WRITES_ONE
      : WRITES_ONE_IN_XML;
  const guardWrite =
    (name: string, at: number) =>
    (args: unknown[], self: unknown): unknown[] => {
      if (name.startsWith("stream")) {
        // Read later, in pieces.
        need(name);
        return args;
      } else {
        return args.length <= at
          ? args
          : args.with(at, guarded(name, args[at], pattern(self)));
      }
    };
  for (const owner of [Element, ShadowRoot]) {
    for (const name of memberNames(owner)) {
      const kind = kindOf(owner, name);
      if (kind === "settable" && /^(?:inner|outer)HTML$/u.test(name)) {
        replaceSetter(owner, name, (html, self) =>
          guarded(name, html, pattern(self)),
        );
      } else if (
        kind === "method" &&
        /HTML(?:Unsafe)?$/u.test(name) &&
        name !== "getHTML"
      ) {
        replaceMethod(
          owner,
          name,
          guardWrite(name, name === "insertAdjacentHTML" ? 1 : 0),
        );
      }
    }
  }
  for (const name of Object.getOwnPropertyNames(Document)) {
    if (/HTML(?:Unsafe)?$/u.test(name)) {
      replaceStatic(Document, name, guardWrite(name, 0));
    }
  }
  replaceMethod(Range, "createContextualFragment", (args) => [
    guarded("createContextualFragment", args[0], WRITES_ONE_IN_XML),
  ]);
  replaceMethod(DOMParser, "parseFromString", (args) => [
    guarded("parseFromString", args[0], WRITES_ONE_IN_XML),
    String(args[1]),
  ]);
  replaceMethod(Document, "execCommand", (args) => {
    const command = String(args[0]);
    if (/^insertHTML$/iu.test(command)) {
      return [command, args[1], guarded(command, args[2], WRITES_ONE_IN_XML)];
    }
    return [command, ...args.slice(1)];
  });
  // Written in pieces, or, with a third argument, another name for `open`.
  for (const name of ["open", "write", "writeln"]) {
    replaceMethod(Document, name, (args) => {
      need(`document.${name}`);
      return args;
    });
  }
};

/** Whatever sets where one points, and what a `<webview>` does. */
const guardAttributes = (
  asked: Asked,
  who: () => Unit,
  need: (name: string) => void,
) => {
  const needFor = (element: unknown, name: string, value: string) => {
    if (element instanceof Element && NAMES_ONE.test(element.localName)) {
      const { localName } = element;
      const isAsked = value === "" || asked.has(inJsx(localName, value));
      if (!(isAsked && who().renderer)) {
        need(`<${localName}> ${name}`);
      }
    }
  };
  for (const [name, at] of [
    ["setAttribute", 1],
    ["setAttributeNS", 2],
  ] as const) {
    replaceMethod(Element, name, (args, self) => {
      const value = String(args[at]);
      needFor(self, name, value);
      return args.with(at, value);
    });
  }
  for (const name of ["setAttributeNode", "setAttributeNodeNS"]) {
    replaceMethod(Element, name, (args, self) => {
      needFor(self, name, args[0] instanceof Attr ? args[0].value : "");
      return args;
    });
  }
  replaceSetter(Attr, "value", (value, self) => {
    const text = String(value);
    needFor((self as Attr).ownerElement, "value", text);
    return text;
  });
  for (const name of ["nodeValue", "textContent"]) {
    replaceSetter(Node, name, (value, self) => {
      if (self instanceof Attr) {
        const text = String(value);
        needFor(self.ownerElement, name, text);
        return text;
      }
      return value;
    });
  }
  for (const name of ["setNamedItem", "setNamedItemNS"]) {
    // A map doesn't say whose it is.
    replaceMethod(NamedNodeMap, name, (args) => {
      need(name);
      return args;
    });
  }
  for (const owner of frameClasses()) {
    for (const name of memberNames(owner)) {
      const kind = kindOf(owner, name);
      if (kind === "settable") {
        replaceSetter(owner, name, (value, self) => {
          needFor(self, name, String(value));
          return value;
        });
      } else if (kind === "method" && name !== "constructor") {
        replaceMethod(owner, name, (args) => {
          need(name);
          return args;
        });
      }
    }
  }
};

/** An app's page has none. */
declare const HTMLWebViewElement: PageClass | undefined;

const frameClasses = (): readonly PageClass[] => [
  HTMLBaseElement,
  HTMLEmbedElement,
  HTMLFrameElement,
  HTMLIFrameElement,
  HTMLLinkElement,
  HTMLMetaElement,
  HTMLObjectElement,
  HTMLScriptElement,
  ...(typeof HTMLWebViewElement === "undefined" ? [] : [HTMLWebViewElement]),
];

/**
 * Hides the page inside a frame a package drew. host-window.ts hides its window
 * by name; here all that only reads goes, so a new way to it is hidden too.
 */
const hideFramePages = () => {
  for (const owner of [
    HTMLEmbedElement,
    HTMLFrameElement,
    HTMLIFrameElement,
    HTMLObjectElement,
  ]) {
    for (const name of memberNames(owner)) {
      if (kindOf(owner, name) === "read-only") {
        replaceWith(owner, name, null);
      }
    }
  }
  for (const owner of [
    HTMLEmbedElement,
    HTMLIFrameElement,
    HTMLObjectElement,
  ]) {
    replaceWith(owner, "getSVGDocument", () => null);
  }
};
