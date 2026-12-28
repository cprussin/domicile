import { describe, expect, it } from "bun:test";
import { fakeContents } from "./fake-files";
import { readWhole } from "./read-whole";

const MEGABYTE = 1024 * 1024;

describe("readWhole", () => {
  it("reads a file larger than one slice", async () => {
    const bytes = new Uint8Array(9 * MEGABYTE).map((_, at) => at % 251);
    const whole = await readWhole(fakeContents({ "/a": bytes }), "/a", {
      type: "application/pdf",
    });
    expect(whole?.type).toBe("application/pdf");
    expect(new Uint8Array((await whole?.arrayBuffer()) ?? [])).toEqual(bytes);
  });

  it("reads no more than asked", async () => {
    const files = fakeContents({ "/a": "a long letter" });
    expect(await (await readWhole(files, "/a", { most: 6 }))?.text()).toBe(
      "a long",
    );
  });

  it("stops once aborted", async () => {
    const stop = new AbortController();
    const files = fakeContents({ "/a": new Uint8Array(9 * MEGABYTE) });
    let slices = 0;
    const whole = readWhole(
      {
        read: (path, range) => {
          slices += 1;
          stop.abort();
          return files.read(path, range);
        },
      },
      "/a",
      { signal: stop.signal },
    );
    expect(await whole).toBeUndefined();
    expect(slices).toBe(1);
  });

  it("says which file it could not read", async () => {
    await expect(readWhole(fakeContents({}), "/gone")).rejects.toThrow(
      "cannot read /gone",
    );
  });
});
