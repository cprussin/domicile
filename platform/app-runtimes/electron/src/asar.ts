// Extracts an Electron asar archive to a directory, unpacked files included.

import {
  chmod,
  copyFile,
  mkdir,
  open,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, normalize, relative, sep } from "node:path";
import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";

/**
 * Writes every file in `archive` under `destination`. Files the archive marks
 * unpacked are copied from `<archive>.unpacked/`, where Electron keeps them.
 */
export const extractAsar = async (
  archive: string,
  destination: string,
): Promise<Result<string, string>> => {
  const handle = await open(archive, "r");
  try {
    const header = await readHeader(handle, archive);
    return await header.mapAsync(async ({ dataOffset, root }) => {
      const { directories, links, packed, unpacked } = listed(root, archive);
      for (const directory of directories) {
        await mkdir(join(destination, directory), { recursive: true });
      }
      for (const path of unpacked) {
        await copyUnpacked(
          join(`${archive}.unpacked`, path),
          join(destination, path),
        );
      }
      for (const batch of batches(packed)) {
        await writeBatch(handle, dataOffset, batch, destination);
      }
      for (const { link, path } of links) {
        await writeLink(link, archive, path, destination);
      }
      return destination;
    });
  } finally {
    await handle.close();
  }
};

type FileHandle = Awaited<ReturnType<typeof open>>;

type FileEntry = {
  readonly executable?: boolean | undefined;
  readonly offset?: string | undefined;
  readonly size: number;
  readonly unpacked?: boolean | undefined;
};

/** A symlink, whose target is a path from the archive's root. */
type LinkEntry = { readonly link: string };

type DirectoryEntry = {
  readonly files: Readonly<
    Record<string, FileEntry | LinkEntry | DirectoryEntry>
  >;
};

const fileEntry = z.object({
  executable: z.boolean().optional(),
  integrity: z.unknown().optional(),
  offset: z.string().optional(),
  size: z.number(),
  unpacked: z.boolean().optional(),
});

const linkEntry = z.object({ link: z.string() });

const directoryEntry: z.ZodType<DirectoryEntry> = z.lazy(() =>
  z.object({
    files: z.record(
      z.string(),
      z.union([directoryEntry, linkEntry, fileEntry]),
    ),
    unpacked: z.boolean().optional(),
  }),
);

/**
 * The archive's file tree and where file data starts. The archive opens with
 * two Chromium pickles: one holding the header pickle's size, then the header
 * pickle, whose payload is the tree as a JSON string.
 */
const readHeader = async (
  handle: FileHandle,
  archive: string,
): Promise<Result<{ root: DirectoryEntry; dataOffset: number }, string>> => {
  const sizePickle = await readAt(handle, 0, 8);
  const headerSize = sizePickle.length === 8 ? sizePickle.readUInt32LE(4) : 0;
  const isSizePickle =
    sizePickle.length === 8 && sizePickle.readUInt32LE(0) === 4;
  const headerPickle = isSizePickle
    ? await readAt(handle, 8, headerSize)
    : Buffer.alloc(0);
  const json =
    headerPickle.length >= 8 && headerPickle.length === headerSize
      ? headerPickle
          .subarray(8, 8 + headerPickle.readInt32LE(4))
          .toString("utf8")
      : "";
  const tree = directoryEntry.safeParse(parseJson(json));
  return tree.success
    ? Ok({ dataOffset: 8 + headerSize, root: tree.data })
    : Err(`${archive} is not an asar archive`);
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    } else {
      throw error;
    }
  }
};

type PackedFile = {
  readonly executable: boolean;
  readonly offset: number;
  readonly path: string;
  readonly size: number;
};

/** What the tree at `root` holds, each path within the archive. */
const listed = (root: DirectoryEntry, archive: string) => {
  const directories: string[] = [];
  const packed: PackedFile[] = [];
  const unpacked: string[] = [];
  const links: { readonly link: string; readonly path: string }[] = [];
  const list = (directory: DirectoryEntry, within: string) => {
    directories.push(within);
    for (const [name, entry] of Object.entries(directory.files)) {
      if (name === ".." || name.includes("/")) {
        throw new Error(`${archive}: ${name} is not a file's name`);
      }
      const path = join(within, name);
      if ("files" in entry) {
        list(entry, path);
      } else if ("link" in entry) {
        links.push({ link: entry.link, path });
      } else {
        if (entry.unpacked === true) {
          unpacked.push(path);
        } else if (entry.offset === undefined) {
          throw new Error(
            `${archive}: ${path} has no offset and is not unpacked`,
          );
        } else {
          packed.push({
            executable: entry.executable === true,
            offset: Number(entry.offset),
            path,
            size: entry.size,
          });
        }
      }
    }
  };
  list(root, "");
  return { directories, links, packed, unpacked };
};

const writeLink = async (
  link: string,
  archive: string,
  path: string,
  destination: string,
) => {
  const target = normalize(link);
  if (isAbsolute(target) || target.split(sep)[0] === "..") {
    throw new Error(`${archive}: ${path} links out of the archive, to ${link}`);
  } else {
    await symlink(relative(dirname(path), target), join(destination, path));
  }
};

/** The most of an archive read at once, but for a larger file. */
const BATCH_BYTES = 8 * 1024 * 1024;

/** The most files open at once. */
const BATCH_FILES = 64;

/**
 * `files` in the order the archive holds them, in runs read at once. An app
 * has tens of thousands of files, and a read and a buffer for each took most
 * of its first start.
 */
const batches = (files: readonly PackedFile[]): PackedFile[][] => {
  const runs: PackedFile[][] = [];
  let start = 0;
  for (const file of files.toSorted((a, b) => a.offset - b.offset)) {
    const run = runs.at(-1);
    if (
      run === undefined ||
      run.length === BATCH_FILES ||
      file.offset + file.size - start > BATCH_BYTES
    ) {
      runs.push([file]);
      start = file.offset;
    } else {
      run.push(file);
    }
  }
  return runs;
};

const writeBatch = async (
  handle: FileHandle,
  dataOffset: number,
  batch: readonly PackedFile[],
  destination: string,
) => {
  const start = Math.min(...batch.map(({ offset }) => offset));
  const end = Math.max(...batch.map(({ offset, size }) => offset + size));
  const data = await readAt(handle, dataOffset + start, end - start);
  await Promise.all(
    batch.map(({ executable, offset, path, size }) =>
      writeFile(
        join(destination, path),
        data.subarray(offset - start, offset - start + size),
        { mode: modeOf(executable) },
      ),
    ),
  );
};

const modeOf = (executable: boolean) => (executable ? 0o755 : 0o644);

/**
 * Copies `source`, executable if it is: `@electron/asar` up to 4.2.0 doesn't
 * say in the archive that an unpacked file is.
 */
const copyUnpacked = async (source: string, target: string) => {
  try {
    await copyFile(source, target);
  } catch (error) {
    // A package may prune what it doesn't need from the unpacked files
    // (nixpkgs drops other platforms' prebuilt modules from ChatGPT's),
    // leaving the header naming them. Electron fails only a read of one,
    // so the mirror leaves it out and the read fails the same way.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    throw error;
  }
  const { mode } = await stat(source);
  await chmod(target, modeOf((mode & 0o100) !== 0));
};

const readAt = async (handle: FileHandle, position: number, length: number) => {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
};
