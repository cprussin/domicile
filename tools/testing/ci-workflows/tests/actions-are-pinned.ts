/**
 * Lists every step or job `uses:` in a directory of workflows that names a
 * third-party Action or reusable workflow by anything but a full commit SHA.
 * A tag or branch can be moved by whoever controls that repository, and the
 * next run would run what it now points at, with this repository's secrets.
 * Local ones (`./…`) and `docker://…@sha256:` images are fine.
 *
 * Usage: bun actions-are-pinned.ts <workflows-dir>
 * Prints one finding per line and exits 0; the test compares the output.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (dir === undefined) {
  throw new Error("usage: bun actions-are-pinned.ts <workflows-dir>");
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const PINNED = /^[^@\s]+@[0-9a-f]{40}$/u;
const DOCKER_PINNED = /^docker:\/\/[^@\s]+@sha256:[0-9a-f]{64}$/u;

const findings: string[] = [];
const check = (file: string, where: string, uses: unknown) => {
  if (uses === undefined) {
    return;
  }
  if (typeof uses !== "string") {
    findings.push(`${file} ${where} uses something this check can't read`);
  } else if (
    !uses.startsWith("./") &&
    !PINNED.test(uses) &&
    !DOCKER_PINNED.test(uses)
  ) {
    findings.push(`${file} ${where} uses ${uses}, not a commit`);
  }
};

for (const file of readdirSync(dir)
  .filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
  .sort()) {
  const workflow: unknown = Bun.YAML.parse(
    readFileSync(join(dir, file), "utf8"),
  );
  // A composite action keeps its steps under `runs`.
  const runs = isObject(workflow) ? workflow.runs : undefined;
  if (isObject(runs) && Array.isArray(runs.steps)) {
    runs.steps.forEach((step, index) => {
      check(file, `runs.steps[${index}]`, isObject(step) ? step.uses : step);
    });
    continue;
  }
  if (!isObject(workflow) || !isObject(workflow.jobs)) {
    findings.push(`${file} has no jobs this check can read`);
    continue;
  }
  for (const [name, job] of Object.entries(workflow.jobs)) {
    if (!isObject(job)) {
      findings.push(`${file} ${name} is a job this check can't read`);
      continue;
    }
    check(file, `${name}`, job.uses);
    if (job.steps !== undefined && !Array.isArray(job.steps)) {
      findings.push(`${file} ${name}.steps is not a list`);
      continue;
    }
    (job.steps ?? []).forEach((step: unknown, index: number) => {
      check(file, `${name}.steps[${index}]`, isObject(step) ? step.uses : step);
    });
  }
}

process.stdout.write(findings.map((line) => `${line}\n`).join(""));
