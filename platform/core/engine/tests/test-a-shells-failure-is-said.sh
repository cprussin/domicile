#!/usr/bin/env bash
# Checks the page says why a shell's `Shell` failed: one that throws, and an
# async one that rejects, before and after it drew.
#
# Runs `kRunShell` out of domicile_shell.cc on a document of its own, so it
# needs no engine.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SHELL_CC="$ROOT/platform/core/engine/src/third_party/blink/renderer/modules/domicile/domicile_shell.cc"
command -v bun >/dev/null 2>&1 || { echo "SKIP: no bun"; exit 77; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
sed -n '/^constexpr char kRunShell/,/^}))js";/p' "$SHELL_CC" |
  sed -e '1s/.*R"js(/export const runShell = /' -e '$s/)js";$/;/' >"$WORK/run-shell.mjs"
grep -q '^export const runShell' "$WORK/run-shell.mjs" || { echo "no kRunShell in $SHELL_CC" >&2; exit 1; }

cat >"$WORK/check.mjs" <<'JAVASCRIPT'
import { writeFileSync } from "node:fs";
import { runShell } from "./run-shell.mjs";

const work = process.argv[2];
let failed = 0;
const check = async (name, shell, { screen, log }) => {
  const drawn = [];
  const logged = [];
  globalThis.document = {
    body: {
      append: (element) => drawn.push(element.textContent),
      get childElementCount() {
        return drawn.length;
      },
    },
    createElement: () => ({ setAttribute: () => {} }),
  };
  console.error = (line) => logged.push(line);
  const module = `${work}/shell-${name.replaceAll(" ", "-")}.mjs`;
  writeFileSync(module, `export const Shell = ${shell};`);
  await new Promise((ran) => {
    runShell(module, {}, { desktop: () => ({}) }, ran);
  });
  await Bun.sleep(0);
  const ok = Bun.deepEquals(drawn, screen) && Bun.deepEquals(logged, log);
  console.log(`  ${ok ? "ok   " : "FAIL "} ${name}`);
  if (!ok) {
    console.log(`    drew ${JSON.stringify(drawn)}, logged ${JSON.stringify(logged)}`);
    failed += 1;
  }
};

const threw = "domicile: the shell's Shell threw: Error: no";
const rejected = "domicile: the shell's Shell rejected: Error: no";
await check("a Shell that throws", `() => { throw new Error("no"); }`, {
  log: [threw],
  screen: [threw],
});
await check("an async Shell that fails before it draws", `async () => { throw new Error("no"); }`, {
  log: [rejected],
  screen: [rejected],
});
await check(
  "an async Shell that fails after it drew",
  `async (body) => { body.append({ textContent: "a desktop" }); throw new Error("no"); }`,
  { log: [rejected], screen: ["a desktop"] },
);
await check("an async Shell that works", "async () => {}", { log: [], screen: [] });
process.exit(failed);
JAVASCRIPT
bun "$WORK/check.mjs" "$WORK"
