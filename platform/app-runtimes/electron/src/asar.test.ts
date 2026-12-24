import { describe, expect, it } from "bun:test";
import {
  mkdtemp,
  readFile,
  readlink,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Err, Ok } from "@cprussin/option-result";

import { extractAsar } from "./asar.ts";
import { writeAsar } from "./asar-fixture.ts";

const scratch = () => mkdtemp(join(tmpdir(), "electron-host-asar-"));

describe(extractAsar, () => {
  it("writes every file, nested directories included", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeAsar(archive, {
      "lib/deep/x.js": { content: "x" },
      "main.js": { content: "console.log(1);" },
      "package.json": { content: `{"main":"main.js"}` },
    });

    expect(await extractAsar(archive, join(dir, "out"))).toEqual(
      Ok(join(dir, "out")),
    );
    expect(await readFile(join(dir, "out/package.json"), "utf8")).toBe(
      `{"main":"main.js"}`,
    );
    expect(await readFile(join(dir, "out/main.js"), "utf8")).toBe(
      "console.log(1);",
    );
    expect(await readFile(join(dir, "out/lib/deep/x.js"), "utf8")).toBe("x");
  });

  it("writes more files, and a larger one, than it reads at once", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    const large = Buffer.alloc(10 * 1024 * 1024, "large").toString();
    const small = Array.from(
      { length: 200 },
      (_, index) => [`lib/${index}.js`, { content: `file ${index}` }] as const,
    );
    await writeAsar(archive, {
      ...Object.fromEntries(small),
      "empty.js": { content: "" },
      "large.bin": { content: large },
      "last.js": { content: "last" },
    });

    await extractAsar(archive, join(dir, "out"));

    const written = await Promise.all(
      small.map(([path]) => readFile(join(dir, "out", path), "utf8")),
    );
    expect(written).toEqual(small.map(([, { content }]) => content));
    expect(await readFile(join(dir, "out/empty.js"), "utf8")).toBe("");
    expect((await readFile(join(dir, "out/large.bin"), "utf8")) === large).toBe(
      true,
    );
    expect(await readFile(join(dir, "out/last.js"), "utf8")).toBe("last");
  });

  it("refuses a file named out of the archive", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeAsar(archive, { "../escaped.js": { content: "x" } });

    await expect(extractAsar(archive, join(dir, "out"))).rejects.toThrow(
      ".. is not a file's name",
    );
  });

  it("keeps executable files executable", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeAsar(archive, {
      "bin/tool": { content: "#!/bin/sh", executable: true },
    });

    await extractAsar(archive, join(dir, "out"));
    expect((await stat(join(dir, "out/bin/tool"))).mode & 0o111).toBe(0o111);
  });

  it("copies unpacked files from beside the archive", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeAsar(archive, {
      "main.js": { content: "packed" },
      "native/addon.node": { content: "binary", unpacked: true },
    });

    await extractAsar(archive, join(dir, "out"));
    expect(await readFile(join(dir, "out/native/addon.node"), "utf8")).toBe(
      "binary",
    );
    expect(await readFile(join(dir, "out/main.js"), "utf8")).toBe("packed");
  });

  it("keeps an unpacked program executable, which the archive may not say it is", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeAsar(archive, {
      "bin/data": { content: "data", unpacked: true },
      "bin/tool": { content: "#!/bin/sh", executable: true, unpacked: true },
    });

    await extractAsar(archive, join(dir, "out"));

    expect((await stat(join(dir, "out/bin/tool"))).mode & 0o777).toBe(0o755);
    expect((await stat(join(dir, "out/bin/data"))).mode & 0o777).toBe(0o644);
  });

  it("leaves out an unpacked file its package pruned, as Electron only fails reading it", async () => {
    // nixpkgs deletes other platforms' prebuilt modules from ChatGPT's
    // app.asar.unpacked, leaving the archive's header naming them.
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeAsar(archive, {
      "main.js": { content: "packed" },
      "prebuilds/darwin-arm64/addon.node": { content: "mac", unpacked: true },
      "prebuilds/linux-x64/addon.node": { content: "linux", unpacked: true },
    });
    await rm(join(`${archive}.unpacked`, "prebuilds/darwin-arm64"), {
      recursive: true,
    });

    expect(await extractAsar(archive, join(dir, "out"))).toEqual(
      Ok(join(dir, "out")),
    );
    expect(
      await readFile(join(dir, "out/prebuilds/linux-x64/addon.node"), "utf8"),
    ).toBe("linux");
    expect(
      await stat(join(dir, "out/prebuilds/darwin-arm64/addon.node")).catch(
        () => undefined,
      ),
    ).toBeUndefined();
  });

  it("makes the archive's links, whose targets start at its root", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeAsar(archive, {
      "node_modules/.pnpm/ws/index.js": { content: "ws" },
      "node_modules/ws": { link: "node_modules/.pnpm/ws" },
    });

    await extractAsar(archive, join(dir, "out"));

    expect(await readlink(join(dir, "out/node_modules/ws"))).toBe(".pnpm/ws");
    expect(
      await readFile(join(dir, "out/node_modules/ws/index.js"), "utf8"),
    ).toBe("ws");
  });

  it.each(["../secret", "/etc/passwd"])(
    "refuses a link that leaves the archive: %s",
    async (link) => {
      const dir = await scratch();
      const archive = join(dir, "app.asar");
      await writeAsar(archive, { "bin/tool": { link } });

      await expect(extractAsar(archive, join(dir, "out"))).rejects.toThrow(
        `${archive}: bin/tool links out of the archive, to ${link}`,
      );
    },
  );

  it("refuses a file that is not an archive", async () => {
    const dir = await scratch();
    const archive = join(dir, "app.asar");
    await writeFile(archive, "not an archive at all");

    expect(await extractAsar(archive, join(dir, "out"))).toEqual(
      Err(`${archive} is not an asar archive`),
    );
  });
});
