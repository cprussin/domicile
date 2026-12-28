import { expect, it } from "bun:test";
import path from "node:path";

/** Ends the process if no one else handles the signal, as `signal-exit` does. */
const ENDS_WHEN_ALONE = `
const alone = () => {
  if (process.listeners("SIGTERM").length === 1) {
    process.off("SIGTERM", alone);
    process.kill(process.pid, "SIGTERM");
  }
};
process.on("SIGTERM", alone);
`;

it("lets a process finish stopping when a library would end it", async () => {
  const child = Bun.spawn(
    [
      process.execPath,
      "-e",
      `
import { untilStopped } from ${JSON.stringify(path.join(import.meta.dir, "until-stopped.ts"))};
const stopped = untilStopped();
${ENDS_WHEN_ALONE}
const alive = setInterval(() => {}, 1000);
console.log("ready");
await stopped;
await Bun.sleep(50);
console.log("stopped");
clearInterval(alive);
process.exit(0);
`,
    ],
    { stderr: "inherit", stdout: "pipe" },
  );
  const decoder = new TextDecoder();
  let output = "";
  for await (const chunk of child.stdout) {
    if (output === "") {
      child.kill("SIGTERM");
    }
    output += decoder.decode(chunk);
  }
  expect(output).toBe("ready\nstopped\n");
  expect(await child.exited).toBe(0);
});
