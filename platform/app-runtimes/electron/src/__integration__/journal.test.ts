import { describe, expect, it } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { nodeExecutable } from "@domicile-desktop/sandbox/sandboxed-env";

import { say } from "../journal.ts";

describe(say, () => {
  it("goes on when nothing reads stderr anymore", async () => {
    const child = spawn(nodeExecutable(), [
      join(import.meta.dirname, "say-unheard.ts"),
    ]);
    child.stderr.destroy();
    await once(child.stderr, "close");
    child.stdin.write("go");

    expect(await text(child.stdout)).toBe("0");
  });
});
