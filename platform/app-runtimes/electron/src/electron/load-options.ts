// What Electron's `loadURL` options ask of a load, as the engine takes them.

import { readFileSync, statSync } from "node:fs";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type {
  LoadOptions,
  Referrer,
  ReferrerPolicy,
} from "../engine-wire-types.ts";
import type { LoadError } from "./navigation.ts";
import { loadError } from "./navigation.ts";
import { bytesOf } from "./wire-values.ts";

/** Electron's `UploadRawData`. */
type UploadRawData = {
  readonly type: "rawData";
  readonly bytes: NodeJS.ArrayBufferView;
};

/** Electron's `UploadFile`. */
type UploadFile = {
  readonly type: "file";
  readonly filePath: string;
  /** Where to start reading, from 0. */
  readonly offset?: number;
  /** How many bytes to read. Below 0, or left out, is to the file's end. */
  readonly length?: number;
  /** When the file last changed, in seconds. 0, or left out, is any time. */
  readonly modificationTime?: number;
};

/** Electron's `LoadURLOptions`, in which an app's `null` is none. */
export type LoadURLOptions = {
  readonly baseURLForDataURL?: string | null;
  readonly extraHeaders?: string | null;
  readonly httpReferrer?:
    | string
    | { readonly policy: string; readonly url: string }
    | null;
  readonly postData?: readonly (UploadRawData | UploadFile)[] | null;
  readonly userAgent?: string;
};

const REFERRER_POLICIES: ReadonlySet<string> = new Set<ReferrerPolicy>([
  "default",
  "no-referrer",
  "no-referrer-when-downgrade",
  "origin",
  "same-origin",
  "strict-origin",
  "strict-origin-when-cross-origin",
  "unsafe-url",
]);

/** An HTTP header's name: RFC 9110's token. */
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/** Chromium's error for each reason a file can't be read. */
const FILE_ERRORS: ReadonlyMap<string, readonly [number, string]> = new Map([
  ["EACCES", [-10, "ERR_ACCESS_DENIED"]],
  ["ENOENT", [-6, "ERR_FILE_NOT_FOUND"]],
  ["EPERM", [-10, "ERR_ACCESS_DENIED"]],
]);

/**
 * What the engine is told of a load of `url` with `options`: `load`, or no
 * key when they ask for nothing. Fails as the load does for a file it can't
 * read to upload, and for a `url` that is no address, which the engine would
 * refuse the window for.
 *
 * As Electron, a referrer or base that is no address, and a line that is no
 * header, are left out, and a base makes the load a GET. Electron says
 * nothing of it; `leftOut` hears what was, without its text.
 */
export const loadOptionsFor = (
  url: string,
  options: LoadURLOptions,
  leftOut: (why: string) => void,
): Result<{ load?: LoadOptions }, LoadError> => {
  if (!URL.canParse(url)) {
    return Err(loadError(-300, "ERR_INVALID_URL", ""));
  }
  const postData = options.postData ?? undefined;
  const referrer = referrerOf(options.httpReferrer ?? "", leftOut);
  const headers = headersOf(options.extraHeaders ?? "", leftOut);
  const base = baseOf(url, options.baseURLForDataURL ?? "", leftOut);
  const carried: LoadOptions = {
    ...(base !== undefined && { base_url_for_data_url: base }),
    ...(headers.length > 0 && { headers }),
    ...(referrer !== undefined && { referrer }),
  };
  if (postData === undefined || base !== undefined) {
    return Ok(Object.keys(carried).length === 0 ? {} : { load: carried });
  } else {
    return bodyOf(url, postData).map((post_data) => ({
      load: { ...carried, post_data },
    }));
  }
};

const referrerOf = (
  given: NonNullable<LoadURLOptions["httpReferrer"]>,
  leftOut: (why: string) => void,
): Referrer | undefined => {
  const { policy, url } =
    typeof given === "object" ? given : { policy: "default", url: given };
  if (url === "") {
    return undefined;
  } else if (!URL.canParse(url)) {
    leftOut("httpReferrer, which is no address");
    return undefined;
  } else if (isReferrerPolicy(policy)) {
    return { policy, url };
  } else {
    leftOut("httpReferrer, whose policy is none Electron has");
    return undefined;
  }
};

const isReferrerPolicy = (policy: string): policy is ReferrerPolicy =>
  REFERRER_POLICIES.has(policy);

const headersOf = (
  text: string,
  leftOut: (why: string) => void,
): [string, string][] => {
  const lines = text.split(/[\r\n]+/).filter((line) => line.trim() !== "");
  const headers = lines
    .map((line): [string, string] => {
      const [name = "", ...value] = line.trim().split(":");
      return [value.length === 0 ? "" : name, value.join(":").trim()];
    })
    .filter(([name, value]) => HEADER_NAME.test(name) && !value.includes("\0"));
  if (headers.length < lines.length) {
    leftOut("extraHeaders lines that are no header");
  }
  return headers;
};

/** The base `url` loads with: only a data: page has one. */
const baseOf = (
  url: string,
  base: string,
  leftOut: (why: string) => void,
): string | undefined => {
  if (base === "") {
    return undefined;
  } else if (!/^\s*data:/i.test(url)) {
    leftOut("baseURLForDataURL, as the page is no data: URL");
    return undefined;
  } else if (URL.canParse(base)) {
    return base;
  } else {
    leftOut("baseURLForDataURL, which is no address");
    return undefined;
  }
};

/**
 * `postData`'s bytes, in base64. The app's process reads the files, never the
 * engine, so a load can't upload one its app couldn't open.
 */
const bodyOf = (
  url: string,
  postData: NonNullable<LoadURLOptions["postData"]>,
): Result<string, LoadError> =>
  postData
    .map((entry) => entryBytes(url, entry))
    .reduce<Result<readonly Buffer[], LoadError>>(
      (read, entry) =>
        read.andThen((before) => entry.map((bytes) => [...before, bytes])),
      Ok([]),
    )
    .map((read) => Buffer.concat(read).toString("base64"));

const entryBytes = (
  url: string,
  entry: UploadRawData | UploadFile,
): Result<Buffer, LoadError> => {
  switch (entry.type) {
    case "rawData": {
      return Ok(rawBytes(entry));
    }
    case "file": {
      return fileBytes(url, entry);
    }
    // An app's entries are any object: Electron's old `blob` ones too.
    default: {
      throw new TypeError(
        `loadURL's postData takes rawData and file entries, not ${String((entry as { type: unknown }).type)}`,
      );
    }
  }
};

const rawBytes = ({ bytes }: UploadRawData) => {
  const read = bytesOf(bytes);
  if (read === undefined) {
    throw new TypeError("loadURL's rawData postData takes a Buffer of bytes");
  } else {
    return read;
  }
};

const fileBytes = (
  url: string,
  { filePath, length = -1, modificationTime = 0, offset = 0 }: UploadFile,
): Result<Buffer, LoadError> =>
  readFile(url, filePath).andThen(({ changed, contents }) =>
    modificationTime !== 0 && Math.trunc(modificationTime) !== changed
      ? Err(loadError(-14, "ERR_UPLOAD_FILE_CHANGED", url))
      : Ok(contents.subarray(offset, length < 0 ? undefined : offset + length)),
  );

/** The file at `path`, and the second it last changed. */
const readFile = (
  url: string,
  path: string,
): Result<{ changed: number; contents: Buffer }, LoadError> => {
  try {
    const changed = Math.trunc(statSync(path).mtimeMs / 1000);
    return Ok({ changed, contents: readFileSync(path) });
  } catch (error) {
    const [errno, name] = FILE_ERRORS.get(
      String((error as NodeJS.ErrnoException).code),
    ) ?? [-2, "ERR_FAILED"];
    return Err(loadError(errno, name, url, { cause: error }));
  }
};
