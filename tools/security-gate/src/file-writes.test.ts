import { describe, expect, it } from "bun:test";

import { fileWriteFindings, fileWrites, mayWriteFiles } from "./file-writes";

const RUST = "platform/core/host/src/a.rs";
const SCRIPT = "platform/system/audio/src/a.ts";

describe("fileWrites", () => {
  it("reads Rust's writes by the paths they resolve to", () => {
    for (const [code, write] of [
      ["fn f() { std::fs::write(&path, text()); }", "std::fs::write(&path)"],
      ["use std::fs; fn f() { fs::rename(&a, b); }", "fs::rename(&a, b)"],
      ["use std::fs as q; fn f() { q::copy(a, b); }", "q::copy(a, b)"],
      ["use std::fs::write as w; fn f() { w(p, t); }", "w(p)"],
      ["use std::fs::File; fn f() { File::create(p); }", "File::create(p)"],
      ["use tokio::fs; fn f() { fs::write(p, t); }", "fs::write(p)"],
      [
        "use std::fs::OpenOptions; fn f() { OpenOptions::new().append(true).open(p); }",
        "OpenOptions::new().append(true).open(p)",
      ],
      [
        "fn f() { std::os::unix::fs::symlink(a, b); }",
        "std::os::unix::fs::symlink(a, b)",
      ],
      [
        "fn f() { libc::open(p, libc::O_CREAT); }",
        "libc::open(p, libc::O_CREAT)",
      ],
      ["fn f() { x.map(std::fs::write); }", "std::fs::write"],
      ["m!(fs::write(p, t));", "fs::write(p"],
      ["pub use std::fs;", "pub use std::fs;"],
      ["fn f() { file.persist(p); }", "file.persist(p)"],
      ["fn f() { m!(file.persist(p)); }", ".persist(p"],
      [
        "use tempfile::Builder; fn f() { Builder::new().tempfile_in(d)?.keep(); }",
        "Builder::new().tempfile_in(d)?.keep()",
      ],
      [
        "fn f() { std::fs::write(p, t); } #[cfg(test)] mod t { use super::*; }",
        "std::fs::write(p)",
      ],
      [
        "fn f() { OpenOptions::default().write(true).open(p); }",
        "OpenOptions::default().write(true).open(p)",
      ],
      ["fn f() { x.map(NamedTempFile::keep); }", "NamedTempFile::keep"],
      ["use super::*; fn f() { File::create(p); }", "File::create(p)"],
      ["use super::fs; fn f() { fs::write(p, t); }", "fs::write(p)"],
      ["use std::fs::*; fn f() { copy(a, b); }", "copy(a, b)"],
      ["fn f() { std::fs::write::<_, _>(p, t); }", "std::fs::write(p)"],
      [
        "fn f() { let mut o = std::fs::OpenOptions::new(); }",
        "std::fs::OpenOptions::new()",
      ],
      [
        "fn f() { screenshot::save(dir, name, b); }",
        "screenshot::save(dir, name)",
      ],
    ] as const) {
      expect([code, fileWrites(RUST, code)]).toEqual([code, [write]]);
    }
  });

  it("passes Rust that reads, and what only tests build", () => {
    for (const code of [
      "fn f() { std::fs::read(p); std::fs::create_dir_all(p); }",
      "use std::fs::OpenOptions; fn f() { OpenOptions::new().read(true).open(p); }",
      "fn f() { libc::open(p, libc::O_RDONLY); }",
      "// std::fs::write(p, t)",
      "struct S { persist: bool } fn f(s: S) { s.persist; }",
      "fn write(p: u8) {} fn f() { write(p); }",
      "#[cfg(test)] mod tests { fn f() { std::fs::write(p, t); } }",
      '#[serde(rename_all = "camelCase")] struct S;',
      "use crate::gbm::Gbm; fn f() { Gbm::open(p); }",
    ]) {
      expect([code, fileWrites(RUST, code)]).toEqual([code, []]);
    }
  });

  it("reads a script's writes, on any object and under any name", () => {
    const from = 'import * as fs from "node:fs";';
    for (const [code, write] of [
      ["await writeFile(path, text());", "writeFile(path)"],
      ["fs.promises.appendFile(p, t);", "fs.promises.appendFile(p)"],
      [`${from} fs.renameSync(a, b);`, "fs.renameSync(a, b)"],
      [`${from} fs.openSync(p, "w");`, 'fs.openSync(p, "w")'],
      [
        'import { rename as move } from "node:fs/promises"; move(a, b);',
        "move(a, b)",
      ],
      ['fs["writeFile"](p, t);', 'fs["writeFile"](p)'],
      ["const save = fs.writeFile;", "fs.writeFile"],
      ["const { writeFile } = fs;", "writeFile"],
      [`${from} fs[key](p, t);`, "fs[key](p, t)"],
      ["new fs.WriteStream(p);", "fs.WriteStream"],
      ['domicile.files["write"](p, t);', 'domicile.files["write"](p)'],
      [`${from} const { rename: move } = fs;`, "move"],
      ["const { writeFile: save } = calls;", "writeFile: save"],
      ["Bun.write(p, t);", "Bun.write(p)"],
      ['import { write } from "bun"; write(p, t);', "write(p)"],
      ["const file = Bun.file(p); file.writer();", "file.writer()"],
      ["Bun.file(p).write(t);", "Bun.file(p).write(t)"],
      ["const { write } = domicile.files;", "write"],
      ["const store = domicile.files; store.write(p, t);", "store.write(p)"],
      ["const save = domicile.files.write;", "domicile.files.write"],
      ["fs.promises.cp(a, b);", "fs.promises.cp(a, b)"],
      ['const { cp } = require("node:fs"); ', "cp"],
      ['import { rename } from "node:fs"; promisify(rename);', "rename"],
      ["const go = () => q.cp(a, b); const q = fs;", "q.cp(a, b)"],
      [
        'export { rename } from "node:fs/promises";',
        'export { rename } from "node:fs/promises";',
      ],
      ["domicile.files!.write(p, t);", "domicile.files!.write(p)"],
      ["const a = domicile.files as Files; a.write(p, t);", "a.write(p)"],
      ["(fs as any).rename(a, b);", "(fs as any).rename(a, b)"],
      ['import * as b from "bun"; b.write(p, t);', "b.write(p)"],
      ['import { file } from "bun"; file(p).write(t);', "file(p).write(t)"],
      ["const { files: { write } } = domicile;", "write"],
      ['import * as q from "node:fs"; go(q);', "q"],
      ['import * as q from "node:fs"; export { q };', "q"],
      ['import * as q from "node:fs"; go(q.promises);', "q.promises"],
      ['go(require("node:fs"));', 'require("node:fs")'],
      ["const x = make(writeFile(p, t)).promises;", "writeFile(p)"],
      ['const q = await import("node:fs"); q.cp(a, b);', "q.cp(a, b)"],
      ['const { promises: { rename } } = require("node:fs");', "rename"],
      ['import x = require("node:fs"); x.cp(a, b);', "x.cp(a, b)"],
      [
        'import("node:fs").then((m) => m.readFile(a));',
        'import("node:fs").then((m) => m.readFile(a))',
      ],
      ["namespace a { writeFile(p, t); }", "writeFile(p)"],
      [
        'import { f } from "../codegen/a";',
        'import { f } from "../codegen/a";',
      ],
      ["domicile.files.write(p, t);", "domicile.files.write(p)"],
    ] as const) {
      expect([code, fileWrites(SCRIPT, code)]).toEqual([code, [write]]);
    }
  });

  it("passes a script that reads, and names that aren't a file's", () => {
    for (const code of [
      'import { readFile } from "node:fs/promises"; readFile(p);',
      'import * as fs from "node:fs"; fs.readFileSync(p); const q = fs;',
      'import { openSync } from "node:fs"; openSync(p, "r"); openSync(p);',
      'import * as fs from "node:fs"; dialog.open(a, b); list.rename(a, b);',
      "const pending = this.promises; await Promise.all(pending);",
      'const q = require("node:fs").promises; q.readFile(p);',
      "socket.write(t); class A { writeFile() { return 1; } }",
      'export { writeFile } from "./calls";',
      "type Calls = { writeFile: (path: string) => void };",
    ]) {
      expect([code, fileWrites(SCRIPT, code)]).toEqual([code, []]);
    }
  });

  it("reads a string naming a file the session runs at its start", () => {
    for (const name of [
      ".bashrc",
      "~/.profile",
      ".config/autostart/x.desktop",
      ".config/systemd/user/x.service",
      ".ssh/authorized_keys",
    ]) {
      expect(fileWrites(SCRIPT, `join(home, "${name}");`)).toHaveLength(1);
      expect(fileWrites(RUST, `fn f() { home.join("${name}"); }`)).toHaveLength(
        1,
      );
    }
    expect(fileWrites(SCRIPT, 'join(home, "profile", "Autostarts");')).toEqual(
      [],
    );
  });
});

describe("fileWriteFindings", () => {
  const found = (before: string | undefined, after: string, path = SCRIPT) =>
    fileWriteFindings([
      { after, path, ...(before === undefined ? {} : { before }) },
    ]);

  it("holds a write the file didn't have, once a file", () => {
    expect(found("", "writeFile(a, t); writeFile(b, t);")).toEqual([
      {
        path: SCRIPT,
        rule: "file-write",
        why: "It writes a file in a place it didn't before: `writeFile(a)`, `writeFile(b)`.",
      },
    ]);
    expect(found(undefined, "writeFile(a, t);")).toHaveLength(1);
    expect(found("writeFile(a, t);", "writeFile(b, t);")).toHaveLength(1);
    expect(
      found("writeFile(a, t);", "writeFile(a, t); writeFile(a, t);"),
    ).toHaveLength(1);
  });

  it("passes one that was there, wherever it moved in the file", () => {
    expect(
      found("writeFile(a, t);", "f();\nwriteFile(\n  a,\n  other,\n);"),
    ).toEqual([]);
    expect(found("writeFile(a, t);", "")).toEqual([]);
  });

  it("reads only what a desktop runs", () => {
    expect(mayWriteFiles("shells/manganese/src/a.tsx")).toBe(true);
    for (const path of [
      "tools/auth/src/a.ts",
      "platform/core/host/tests/a.rs",
      "platform/system/audio/src/a.test.ts",
      "site/src/a.ts",
      "platform/core/engine/src/a.cc",
      "platform/core/engine/scripts/a.js",
      "platform/sdk/core/codegen/generate-a.ts",
      "platform/app-runtimes/electron/src/a.node-test.ts",
    ]) {
      expect([path, mayWriteFiles(path)]).toEqual([path, false]);
    }
  });
});
