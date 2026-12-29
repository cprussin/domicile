// Runs the builder as `domicile` does, for a user with a home of their own.

import path from "node:path";
import { env } from "node:process";

import { z } from "zod";

const ROOT = path.join(import.meta.dir, "../../../..");
const UNCONFINED = path.join(import.meta.dir, "../../fixtures/unconfined");

const step = z.looseObject({
  module: z.string().optional(),
  root: z.string().optional(),
  step: z.string(),
});

type User = { readonly home: string; readonly registry: string };

/** Starts the builder with `args`, its stdin open. */
export const startBuilder = (
  { home, registry }: User,
  args: readonly string[],
) =>
  Bun.spawn(
    [
      "bun",
      path.join(ROOT, "tools/builder/src/main.ts"),
      ...args,
      "--domicile",
      ROOT,
      "--cache",
      path.join(home, "cache"),
      "--pins",
      path.join(home, "pins"),
      "--confine",
      UNCONFINED,
    ],
    {
      cwd: home,
      env: {
        ...env,
        BUN_CONFIG_REGISTRY: registry,
        HOME: home,
        NO_PROXY: "127.0.0.1",
      },
      stdin: "pipe",
      stdout: "pipe",
    },
  );

/** Runs the builder with `args`, and returns the steps it reports. */
export const runBuilder = async (
  user: User,
  args: readonly string[],
  stdin = "",
) => {
  const child = startBuilder(user, args);
  child.stdin.write(stdin);
  await child.stdin.end();
  return stepsIn(await new Response(child.stdout).text());
};

export const stepsIn = (out: string) =>
  out
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => step.parse(JSON.parse(line)));
