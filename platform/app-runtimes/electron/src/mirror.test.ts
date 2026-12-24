import { describe, expect, it } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Err, Ok } from "@cprussin/option-result";

import { writeAsar } from "./asar-fixture.ts";
import { mirrorResources, sweepMirrors } from "./mirror.ts";

const install = async () => {
  const dir = await mkdtemp(join(tmpdir(), "electron-host-mirror-"));
  const resources = join(dir, "install/resources");
  await writeAsar(join(resources, "app.asar"), {
    "main.js": { content: "one" },
  });
  await mkdir(join(resources, "bin"), { recursive: true });
  await writeFile(join(resources, "icon.png"), "png");
  await writeFile(join(resources, "../app-binary"), "elf");
  return { cache: join(dir, "cache"), resources };
};

const partialsIn = async (cache: string) =>
  (await readdir(cache)).filter((name) => name.includes(".partial"));

/** Longer ago than a mirror is kept with no start. */
const LONG_AGO = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);

/** Above the kernel's highest pid. */
const NO_PID = 4_194_305;

describe(mirrorResources, () => {
  it("extracts each archive to a directory and links the rest", async () => {
    const { cache, resources } = await install();

    const mirror = (await mirrorResources(resources, cache)).unwrapOr("");
    expect(await readFile(join(mirror, "app.asar/main.js"), "utf8")).toBe(
      "one",
    );
    expect(await readlink(join(mirror, "icon.png"))).toBe(
      join(resources, "icon.png"),
    );
    expect(await readlink(join(mirror, "bin"))).toBe(join(resources, "bin"));
  });

  it("links what sits beside the resources, so paths up from them resolve", async () => {
    const { cache, resources } = await install();

    const mirror = (await mirrorResources(resources, cache)).unwrapOr("");
    expect(await readlink(join(mirror, "../app-binary"))).toBe(
      join(resources, "../app-binary"),
    );
  });

  it("reuses the mirror while the archives are unchanged", async () => {
    const { cache, resources } = await install();
    const first = (await mirrorResources(resources, cache)).unwrapOr("");
    await writeFile(join(first, "app.asar/main.js"), "touched");

    const second = (await mirrorResources(resources, cache)).unwrapOr("");
    expect(second).toBe(first);
    expect(await readFile(join(second, "app.asar/main.js"), "utf8")).toBe(
      "touched",
    );
  });

  it("makes a new mirror when an archive changes", async () => {
    const { cache, resources } = await install();
    const first = (await mirrorResources(resources, cache)).unwrapOr("");
    await writeAsar(join(resources, "app.asar"), {
      "main.js": { content: "updated" },
    });

    const second = (await mirrorResources(resources, cache)).unwrapOr("");
    expect(second).not.toBe(first);
    expect(await readFile(join(second, "app.asar/main.js"), "utf8")).toBe(
      "updated",
    );
  });

  it("gives every start the whole mirror when an app is opened twice at once", async () => {
    const { cache, resources } = await install();
    const files = Array.from({ length: 300 }, (_, index) => `lib/${index}.js`);
    await writeAsar(
      join(resources, "app.asar"),
      Object.fromEntries(files.map((file) => [file, { content: file }])),
    );

    const [first, second] = await Promise.all([
      mirrorResources(resources, cache),
      mirrorResources(resources, cache),
    ]);

    const mirror = first.unwrapOr("");
    expect(second).toEqual(first);
    expect(await readdir(join(mirror, "app.asar/lib"))).toHaveLength(300);
    expect(await partialsIn(cache)).toEqual([]);
  });

  it("runs an app with no archive where it is", async () => {
    const { cache, resources } = await install();
    await rm(join(resources, "app.asar"));

    expect(await mirrorResources(resources, cache)).toEqual(Ok(resources));
    await expect(readdir(cache)).rejects.toThrow("ENOENT");
  });

  it("leaves nothing of a mirror it couldn't make", async () => {
    const { cache, resources } = await install();
    await writeFile(join(resources, "broken.asar"), "nope");

    await mirrorResources(resources, cache);

    expect(await partialsIn(cache)).toEqual([]);
  });

  it("reports an archive it can't read", async () => {
    const { cache, resources } = await install();
    await writeFile(join(resources, "broken.asar"), "nope");

    expect(await mirrorResources(resources, cache)).toEqual(
      Err(`${join(resources, "broken.asar")} is not an asar archive`),
    );
  });
});

describe(sweepMirrors, () => {
  it("deletes a mirror not started for a month, unless a host still runs from it", async () => {
    const cache = await mkdtemp(join(tmpdir(), "electron-host-sweep-"));
    for (const name of ["ended", "recent", "running", "unused"]) {
      await mkdir(join(cache, name, "resources"), { recursive: true });
      if (name !== "recent") {
        await utimes(join(cache, name), LONG_AGO, LONG_AGO);
      }
    }
    await writeFile(join(cache, `ended.host-${NO_PID}`), "");
    await writeFile(join(cache, `running.host-${process.pid}`), "");

    await sweepMirrors(cache);

    expect((await readdir(cache)).sort()).toEqual([
      "recent",
      "running",
      `running.host-${process.pid}`,
    ]);
  });

  it("deletes what another app's sweep is deleting too", async () => {
    const cache = await mkdtemp(join(tmpdir(), "electron-host-sweep-"));
    for (let index = 0; index < 20; index += 1) {
      const root = join(cache, `unused${index}`);
      await mkdir(root);
      await utimes(root, LONG_AGO, LONG_AGO);
    }

    await Promise.all([sweepMirrors(cache), sweepMirrors(cache)]);

    expect(await readdir(cache)).toEqual([]);
  });

  it("deletes what a start that was killed had made, not what one is making", async () => {
    const cache = await mkdtemp(join(tmpdir(), "electron-host-sweep-"));
    await mkdir(join(cache, `a.partial-${NO_PID}-x/resources`), {
      recursive: true,
    });
    await mkdir(join(cache, `a.partial-${process.pid}-y`));

    await sweepMirrors(cache);

    expect(await readdir(cache)).toEqual([`a.partial-${process.pid}-y`]);
  });

  it("keeps the mirror an app starts from, however old, while its host runs and after", async () => {
    const { cache, resources } = await install();
    const mirror = (await mirrorResources(resources, cache)).unwrapOr("");
    const root = dirname(mirror);
    await utimes(root, LONG_AGO, LONG_AGO);

    await mirrorResources(resources, cache);
    expect((await readdir(cache)).sort()).toEqual([
      basename(root),
      `${basename(root)}.host-${process.pid}`,
    ]);
    // As once the host has gone.
    await rm(`${root}.host-${process.pid}`);
    await sweepMirrors(cache);

    expect(await readdir(cache)).toEqual([basename(root)]);
  });
});
