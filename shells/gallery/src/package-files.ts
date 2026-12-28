// Reads the files in an npm tarball. The installer reads the same bytes with
// other code, so anything two readers could take differently is refused:
// otherwise a package could show one package.json here and run with another.

import { gunzipSync } from "node:zlib";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";

const BLOCK = 512;
const MAX_BYTES = 64 * 1024 * 1024;

export type PackageFiles = ReadonlyMap<string, Uint8Array>;

/** Each file by its path in the package, or why the tarball is refused. */
export const packageFiles = (
  tarball: Uint8Array,
  { maxBytes = MAX_BYTES }: { maxBytes?: number } = {},
): Result<PackageFiles, string> =>
  unzip(tarball, maxBytes).andThen((archive) => {
    const files = new Map<string, Uint8Array>();
    let offset = 0;
    let pax: PaxHeader | undefined;
    while (!isEmpty(archive.subarray(offset, offset + BLOCK))) {
      const entry = readEntry(archive, offset);
      if (entry === undefined) {
        return Err("has a damaged file in its archive");
      }
      const name = pax?.path ?? entry.name;
      if (pax?.size !== undefined && pax.size !== entry.body.length) {
        return Err(`has ${name} in it with two sizes`);
      }
      pax = undefined;
      switch (entry.kind) {
        case PAX: {
          pax = readPax(entry.body);
          if (pax === undefined) {
            return Err(`has a header this can't read before ${name}`);
          }
          break;
        }
        case FOLDER: {
          break;
        }
        case FILE:
        case OLD_FILE: {
          const path = pathInPackage(name);
          if (path === undefined) {
            return Err(`has a file at ${name}`);
          } else if (files.has(path)) {
            return Err(`has ${path} in it twice`);
          } else {
            files.set(path, entry.body);
          }
          break;
        }
        default: {
          return Err(`has ${name}, which is neither a file nor a folder`);
        }
      }
      offset = entry.next;
    }
    return isEmpty(archive.subarray(offset))
      ? Ok(files)
      : Err("has files after the end of its archive");
  });

const PAX = "x";
const FOLDER = "5";
const FILE = "0";
/** As old archives write it: a zero byte. */
const OLD_FILE = "";

const unzip = (
  tarball: Uint8Array,
  maxOutputLength: number,
): Result<Uint8Array, string> => {
  try {
    return Ok(gunzipSync(tarball, { maxOutputLength }));
  } catch {
    // zlib throws for bad bytes and for too many of them.
    return Err("isn't an archive npm could unpack");
  }
};

type ArchiveEntry = {
  body: Uint8Array;
  kind: string;
  name: string;
  /** Where the next entry's header starts. */
  next: number;
};

const readEntry = (
  archive: Uint8Array,
  offset: number,
): ArchiveEntry | undefined => {
  const header = archive.subarray(offset, offset + BLOCK);
  const size = octal(header.subarray(124, 136));
  const folder = text(header.subarray(345, 500));
  const start = offset + BLOCK;
  return header.length < BLOCK ||
    size === undefined ||
    octal(header.subarray(148, 156)) !== checksum(header) ||
    (folder !== "" && !isUstar(header)) ||
    start + size > archive.length
    ? undefined
    : {
        body: archive.subarray(start, start + size),
        kind: text(header.subarray(156, 157)),
        name: [folder, text(header.subarray(0, 100))]
          .filter((part) => part !== "")
          .join("/"),
        next: start + Math.ceil(size / BLOCK) * BLOCK,
      };
};

/** Whether a header is of the one format that puts a folder before the name. */
const isUstar = (header: Uint8Array): boolean =>
  new TextDecoder().decode(header.subarray(257, 263)) === "ustar\0";

/** The header's bytes added up, with its checksum field read as spaces. */
const checksum = (header: Uint8Array): number =>
  header.reduce(
    (sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte),
    0,
  );

const octal = (field: Uint8Array): number | undefined => {
  const digits = text(field).trim();
  return /^[0-7]+$/.test(digits) ? Number.parseInt(digits, 8) : undefined;
};

/** A field's text, up to its first zero byte. */
const text = (field: Uint8Array): string => {
  const end = field.indexOf(0);
  return new TextDecoder().decode(end === -1 ? field : field.subarray(0, end));
};

/** What a pax header says of the entry after it. */
type PaxHeader = { path: string; size: number | undefined };

/** A pax header as npm writes it for a long name; undefined if it sets more. */
const readPax = (body: Uint8Array): PaxHeader | undefined => {
  const lines = new TextDecoder().decode(body).split("\n");
  const records = lines.slice(0, -1).flatMap(paxRecord);
  const { path, size } = Object.fromEntries(records);
  return lines.at(-1) !== "" ||
    records.length !== lines.length - 1 ||
    new Set(records.map(([key]) => key)).size !== records.length ||
    path === undefined
    ? undefined
    : { path, size: size === undefined ? undefined : Number(size) };
};

/** One line's key and value, or none for one this can't read. */
const paxRecord = (line: string): [key: string, value: string][] => {
  const [, length, key, value] =
    /^(\d+) (mtime|path|size)=([^\0\n]+)$/.exec(line) ?? [];
  return key === undefined ||
    value === undefined ||
    Number(length) !== Buffer.byteLength(`${line}\n`)
    ? []
    : [[key, value]];
};

/** The path npm unpacks to: without its first folder. */
const pathInPackage = (name: string): string | undefined => {
  const [root, ...parts] = name.split("/");
  return root === "" ||
    parts.length === 0 ||
    [root, ...parts].some((part) => part === "" || /^\.{1,2}$/.test(part ?? ""))
    ? undefined
    : parts.join("/");
};

const isEmpty = (bytes: Uint8Array): boolean =>
  bytes.every((byte) => byte === 0);
