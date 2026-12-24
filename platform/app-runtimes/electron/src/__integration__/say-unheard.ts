// Says lines on a stderr whose reader is gone, which `journal.test.ts` closes
// before it writes to stdin, and prints how many errors nothing caught.

import { once } from "node:events";

import { Priority, say } from "../journal.ts";

const uncaught: unknown[] = [];
process.on("uncaughtException", (error) => uncaught.push(error));

await once(process.stdin, "data");
say(Priority.Error, "one");
await new Promise((resolve) => setImmediate(resolve));
say(Priority.Error, "two");
await new Promise((resolve) => setImmediate(resolve));
process.stdout.write(String(uncaught.length));
process.exit();
