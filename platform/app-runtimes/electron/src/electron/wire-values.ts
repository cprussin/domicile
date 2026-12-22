// IPC's values as the engine carries them between the app and its pages:
// JSON, with what Electron's structured clone carries and JSON doesn't as an
// object of one key. Each run of bytes is BYTES, holding them in base64, since
// VS Code's IPC is nothing but bytes; every other kind is VALUE, holding its
// name and its parts. The engine's preload bootstrap (electron_preload.cc)
// does the same on the page's side.

import { types } from "node:util";

/** The one key of a run of bytes on the wire. */
const BYTES = "$domicileBytes";
/** The one key of any other value JSON lacks. */
const VALUE = "$domicileValue";

/**
 * `value` as it goes to a page, which gets each Buffer, typed array, DataView
 * or ArrayBuffer in it as a Uint8Array.
 */
export const toWire = (value: unknown): unknown =>
  JSON.parse(JSON.stringify([tagged(value)]))[0];

/** `values`, each as it goes to a page. */
export const allToWire = (values: readonly unknown[]): unknown[] =>
  values.map(toWire);

/**
 * `value` as a page sent it, each run of bytes in it a Buffer, as Electron's
 * main process gets a page's bytes.
 */
export const fromWire = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(fromWire);
  } else if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    const [only] = entries;
    if (entries.length === 1 && only !== undefined) {
      const [key, held] = only;
      if (key === BYTES && typeof held === "string") {
        return Buffer.from(held, "base64");
      } else if (key === VALUE && Array.isArray(held)) {
        const read = held.map(fromWire);
        try {
          return untagged(read);
        } catch {
          // No tag of ours: a page's own object that looks like one, which
          // must not stop the engine's other events. Its parts are read once
          // for both: again at each depth, a small one would take hours.
          return { [VALUE]: read };
        }
      }
    }
    return Object.fromEntries(
      entries.map(([key, each]) => [key, fromWire(each)]),
    );
  } else {
    return value;
  }
};

/** `values`, each as a page sent it. */
export const allFromWire = (values: readonly unknown[]): unknown[] =>
  values.map(fromWire);

/** `value` with what JSON lacks tagged, ahead of JSON's own `toJSON`s. */
const tagged = (value: unknown): unknown => {
  switch (typeof value) {
    case "undefined": {
      return { [VALUE]: ["undefined"] };
    }
    case "bigint": {
      return { [VALUE]: ["bigint", String(value)] };
    }
    case "number": {
      return Number.isFinite(value)
        ? value
        : { [VALUE]: ["number", String(value)] };
    }
    case "object": {
      return value === null ? null : taggedObject(value);
    }
    default: {
      return value;
    }
  }
};

const taggedObject = (value: object): unknown => {
  // Node's checks, not instanceof or isView: the app's view of a resizable
  // buffer, as execa's output is, reaches the host as a proxy, which only a
  // check outside the sandbox sees through.
  if (types.isArrayBuffer(value)) {
    return { [BYTES]: Buffer.from(value).toString("base64") };
  } else if (types.isTypedArray(value) || types.isDataView(value)) {
    return {
      [BYTES]: Buffer.from(
        value.buffer,
        value.byteOffset,
        value.byteLength,
      ).toString("base64"),
    };
  } else if (Array.isArray(value)) {
    return value.map(tagged);
  } else if (types.isDate(value)) {
    return { [VALUE]: ["date", value.getTime()] };
  } else if (types.isMap(value)) {
    return { [VALUE]: ["map", [...value].map((entry) => entry.map(tagged))] };
  } else if (types.isSet(value)) {
    return { [VALUE]: ["set", [...value].map(tagged)] };
  } else if (types.isNativeError(value)) {
    const { message, name, stack } = value;
    return { [VALUE]: ["error", { message, name, stack }] };
  } else if ("toJSON" in value && typeof value.toJSON === "function") {
    return JSON.parse(JSON.stringify(value));
  } else {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, each]) => each !== undefined)
        .map(([key, each]) => [key, tagged(each)]),
    );
  }
};

/** The errors a structured clone keeps the kind of; any other is an Error. */
const errorOf = (name: string | undefined, message: string | undefined) => {
  switch (name) {
    case "EvalError": {
      return new EvalError(message);
    }
    case "RangeError": {
      return new RangeError(message);
    }
    case "ReferenceError": {
      return new ReferenceError(message);
    }
    case "SyntaxError": {
      return new SyntaxError(message);
    }
    case "TypeError": {
      return new TypeError(message);
    }
    case "URIError": {
      return new URIError(message);
    }
    default: {
      return new Error(message);
    }
  }
};

/**
 * The text a number was sent as. Nothing else is turned into text: a long
 * bigint inside a bigint would be converted again at each depth.
 */
const textOf = (parts: unknown): string => {
  if (typeof parts !== "string") {
    throw new Error("a page sent a number that isn't text");
  }
  return parts;
};

/** The value whose name and parts, already read, `held` is. */
const untagged = (held: readonly unknown[]): unknown => {
  const [kind, parts] = held;
  switch (kind) {
    case "undefined": {
      return undefined;
    }
    case "bigint": {
      return BigInt(textOf(parts));
    }
    case "number": {
      return Number(textOf(parts));
    }
    case "date": {
      return new Date(typeof parts === "number" ? parts : Number.NaN);
    }
    case "map": {
      return new Map(parts as [unknown, unknown][]);
    }
    case "set": {
      return new Set(parts as unknown[]);
    }
    case "error": {
      const { message, name, stack } = parts as Record<string, string>;
      return Object.assign(errorOf(name, message), { stack });
    }
    default: {
      throw new Error(`a page sent a value of a kind IPC lacks: ${kind}`);
    }
  }
};
