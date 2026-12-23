/**
 * Lists each GitHub App token a workflow mints wider than it must be. An App's
 * key mints a token with every permission, on every repository, the App has.
 * So each `actions/create-github-app-token` step names its permissions, names
 * its repositories when it names an owner, and runs in an environment, which
 * limits the branches whose workflows can read the key. Prints one
 * `workflow job step: what` line each; none is a pass.
 *
 *   bun app-tokens-are-narrow.ts <workflows dir>
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isStep = (
  value: unknown,
): value is { readonly uses?: unknown; readonly with?: unknown } =>
  isObject(value);

// A workflow's jobs by name. Throws on one without any, which GitHub refuses.
const jobsOf = (file: string): [string, Record<string, unknown>][] => {
  const workflow: unknown = parse(readFileSync(file, "utf8"));
  if (!isObject(workflow) || !isObject(workflow.jobs)) {
    throw new Error(`${file} has no jobs`);
  }
  return Object.entries(workflow.jobs).map(([name, job]) => {
    if (!isObject(job)) {
      throw new Error(`${file} ${name} is not a job`);
    }
    return [name, job];
  });
};

const dir = process.argv[2];
if (dir === undefined) {
  throw new Error("usage: app-tokens-are-narrow.ts <workflows dir>");
}

const problems = (
  environment: unknown,
  inputs: Record<string, unknown>,
): string[] => [
  ...(typeof environment === "string" && !environment.includes("${{")
    ? []
    : ["not in a named environment"]),
  ...(Object.keys(inputs).some((name) => name.startsWith("permission-"))
    ? []
    : ["names no permission, so it gets all the App has"]),
  ...("owner" in inputs && !("repositories" in inputs)
    ? ["names an owner and no repositories, so it reaches all the App does"]
    : []),
];

const findings = readdirSync(dir)
  .filter((name) => /\.ya?ml$/u.test(name))
  .sort()
  .flatMap((file) =>
    jobsOf(join(dir, file)).flatMap(([name, { environment, steps }]) =>
      (Array.isArray(steps) ? steps : []).flatMap((step: unknown, index) =>
        isStep(step) &&
        typeof step.uses === "string" &&
        /^actions\/create-github-app-token@/iu.test(step.uses)
          ? problems(environment, isObject(step.with) ? step.with : {}).map(
              (problem) => `${file} ${name} ${String(index)}: ${problem}`,
            )
          : [],
      ),
    ),
  );

process.stdout.write(findings.map((line) => `${line}\n`).join(""));
