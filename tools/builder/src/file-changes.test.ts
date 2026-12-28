import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { fileChanges } from "./file-changes";

const project = (
  files: Readonly<Record<string, string | Uint8Array>>,
): string => {
  const directory = mkdtempSync(path.join(tmpdir(), "files-"));
  mkdirSync(path.join(directory, "node_modules"));
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(directory, "node_modules", name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  return directory;
};

describe("fileChanges", () => {
  it("counts the shell's files apart from its packages'", () => {
    const before = project({
      "ms/index.js": "a\n",
      "oak/index.js": "a\nb\n",
      "oak/README.md": "same\n",
    });
    const after = project({
      "ms/index.js": "b\n",
      "oak/index.js": "a\nc\n",
      "oak/new.js": "d\n",
      "oak/node_modules/ms/index.js": "e\n",
      "oak/README.md": "same\n",
    });
    expect(fileChanges("oak", before, after)).toMatchObject({
      packages: { added: 2, changed: 2, removed: 1 },
      shell: { added: 2, changed: 2, removed: 1 },
      unreadable: [],
    });
  });

  it("shows each file's changes under its name", () => {
    const { text } = fileChanges(
      "oak",
      project({ "oak/index.js": "a\n" }),
      project({ "oak/index.js": "b\n" }),
    );
    expect(text).toBe(
      "--- oak/index.js\n+++ oak/index.js\n@@ -1,1 +1,1 @@\n-a\n+b\n",
    );
  });

  it("names a changed file nobody can read, and shows none of it", () => {
    const minified = `const a=1;${"b();".repeat(2000)}`;
    const { text, unreadable } = fileChanges(
      "oak",
      project({ "ms/data.bin": "\0a", "oak/dist/shell.js": "a" }),
      project({ "ms/data.bin": "\0b", "oak/dist/shell.js": minified }),
    );
    expect(unreadable).toEqual(["ms/data.bin", "oak/dist/shell.js"]);
    expect(text).not.toContain("b();");
  });

  it("names a file whose changed bytes are no text", () => {
    const { shell, text, unreadable } = fileChanges(
      "oak",
      project({ "oak/font.bin": Uint8Array.of(0x61, 0xff) }),
      project({ "oak/font.bin": Uint8Array.of(0x61, 0xfe) }),
    );
    expect(shell.changed).toBe(1);
    expect(unreadable).toEqual(["oak/font.bin"]);
    expect(text).not.toContain("@@");
  });

  it("compares a link by where it leads, without following it", () => {
    const before = project({ "oak/index.js": "a\n" });
    const after = project({ "oak/index.js": "a\n" });
    symlinkSync("/etc/hostname", path.join(after, "node_modules/oak/link"));
    const { shell, text } = fileChanges("oak", before, after);
    expect(shell).toEqual({ added: 1, changed: 1, removed: 0 });
    expect(text).toContain("+link to /etc/hostname");
  });

  it("shows what a file would hide from a terminal's reader", () => {
    const { text } = fileChanges(
      "oak",
      project({ "oak/index.js": "" }),
      project({ "oak/index.js": "a\u001B[2Kb\u202Ec\td\n" }),
    );
    expect(text).toContain("+a\\u{1b}[2Kb\\u{202e}c\td");
  });
});
