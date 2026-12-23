#!/usr/bin/env bun
// Starts a Domicile shell in a new directory:
//
//   bun create @domicile-desktop/shell <directory> [--no-react]

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { projectFiles } from "./project";

const USAGE = `usage: bun create @domicile-desktop/shell <directory> [--no-react]

Starts a Domicile shell in <directory>, in React unless --no-react.
`;

/** What the user has to do differently, and the exit code that says so. */
class Refusal extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

const main = (args: readonly string[]): void => {
  const { directory, react } = asked(args);
  // A repository made ahead of the shell is still a new project.
  if (
    existsSync(directory) &&
    readdirSync(directory).some((name) => name !== ".git")
  ) {
    throw new Refusal(1, `${directory} isn't empty. Name a new directory.\n`);
  }
  const files = projectFiles(packageName(directory), react);
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(directory, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  process.stdout.write(`Started a shell in ${directory}. To run it:

  cd ${directory}
  bun install
  bun run build
  domicile .
`);
};

const asked = (args: readonly string[]) => {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      args: [...args],
      options: { "no-react": { type: "boolean" } },
    });
    const [directory, ...rest] = positionals;
    if (directory !== undefined && rest.length === 0) {
      return { directory, react: values["no-react"] !== true };
    }
  } catch {
    // An option it doesn't have.
  }
  throw new Refusal(2, USAGE);
};

/** The npm name for a project in `directory`. */
const packageName = (directory: string): string => {
  const name = path
    .basename(path.resolve(directory))
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-|-$/g, "");
  return name === "" ? "my-desktop" : name;
};

try {
  main(process.argv.slice(2));
} catch (error) {
  if (error instanceof Refusal) {
    process.stderr.write(error.message);
    process.exit(error.code);
  } else {
    throw error;
  }
}
