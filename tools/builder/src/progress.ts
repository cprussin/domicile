// The builder's progress output: one JSON line per step on stdout, which
// `domicile` shows as a progress bar.

import type { FileChanges } from "./file-changes";
import type { PackageChange } from "./lockfile";
import type { ListedSite } from "./package";
import type { Publisher } from "./publisher";
import type { PublisherChange } from "./publisher-change";
import { PublisherChangeKind } from "./publisher-change";
import { shown } from "./said";

/** The kind of step a line reports. */
export enum StepKind {
  Resolving,
  Installing,
  Bundling,
  Built,
  Evaluated,
  Serving,
  Installed,
  Current,
  Update,
  Updated,
  Kept,
  Looking,
  Listed,
  Failed,
}

/** The package a shell is: what the user ran, and what its package lists. */
export type ShellPackage = {
  /** What its `package.json` calls itself, if anything. */
  name: string | undefined;
  /** `undefined` means it has no list; `domicile` decides what that allows. */
  permissions: readonly string[] | undefined;
  /** `undefined` for one whose publisher wasn't checked. */
  publisher?: Publisher | undefined;
  /** Why it wants what it lists, in its own words. */
  reasons: Readonly<Record<string, string>>;
  /** What it lists for one website each, beyond `permissions`. */
  sites: readonly ListedSite[];
  /** A package's spec, or what `specOf` says of an entry. */
  spec: string;
};

/** The latest version, which the user's wait holds back, and how old it is. */
type Waiting = { readonly age: string; readonly version: string };

/** A shell package that ran for the first time. */
type InstalledShell = {
  readonly name: string;
  readonly published: string | undefined;
  readonly publisher: Publisher | undefined;
  readonly version: string;
};

/** An update to a shell, for the user to look over. */
export type ShellUpdate = {
  /** The file that has every change, as a unified diff. */
  readonly changes: string;
  readonly files: Pick<FileChanges, "packages" | "shell">;
  readonly from: string;
  readonly name: string;
  readonly packages: readonly PackageChange[];
  readonly published: string | undefined;
  /** `undefined` for a shell from an address, such as GitHub. */
  readonly publisher: PublisherChange | undefined;
  /** The shell as the user names it. */
  readonly spec: string;
  readonly to: string;
  readonly unreadable: readonly string[];
  readonly waiting: Waiting | undefined;
};

export const Step = {
  /**
   * The entry is built; the engine serves `module` from `root`, and the page,
   * `shell`, may load from `origins`.
   */
  Built: ({
    cached,
    module,
    origins,
    root,
    shell,
  }: {
    cached: boolean;
    module: string;
    origins: readonly string[];
    root: string;
    shell: ShellPackage;
  }) => ({
    cached,
    kind: StepKind.Built as const,
    module,
    origins,
    root,
    shell,
  }),
  /** Bundling the entry against Domicile's packages. */
  Bundling: () => ({ kind: StepKind.Bundling as const }),
  /** The shell runs its newest version. */
  Current: (spec: string, version: string, waiting: Waiting | undefined) => ({
    kind: StepKind.Current as const,
    spec,
    version,
    waiting,
  }),
  /**
   * The config is evaluated; its sections are JSON at `config`, and `shell` is
   * whether it exports a `Shell`.
   */
  Evaluated: (config: string, shell: boolean, cached: boolean) => ({
    cached,
    config,
    kind: StepKind.Evaluated as const,
    shell,
  }),
  /** The build failed, with the reason. */
  Failed: (why: string) => ({ kind: StepKind.Failed as const, why }),
  /** A shell package runs for the first time, and stays at `version`. */
  Installed: (shell: InstalledShell) => ({
    kind: StepKind.Installed as const,
    shell,
  }),
  /** Installing the packages the entry imports that the project lacks. */
  Installing: (packages: readonly string[]) => ({
    kind: StepKind.Installing as const,
    packages,
  }),
  /** The user turned an update down. */
  Kept: () => ({ kind: StepKind.Kept as const }),
  /** A shell's version, and the one it can update to, if any. */
  Listed: (spec: string, from: string, to: string | undefined) => ({
    from,
    kind: StepKind.Listed as const,
    spec,
    to,
    why: undefined,
  }),
  /** Looking for updates to shells. */
  Looking: () => ({ kind: StepKind.Looking as const }),
  /** Reading what the entry imports. */
  Resolving: () => ({ kind: StepKind.Resolving as const }),
  /**
   * The entry is served with hot module replacement; the engine serves
   * `module` from the dev server listening on `socket`, and the page, `shell`,
   * may load from `origins`.
   */
  Serving: ({
    module,
    origins,
    shell,
    socket,
  }: {
    module: string;
    origins: readonly string[];
    shell: ShellPackage;
    socket: string;
  }) => ({
    kind: StepKind.Serving as const,
    module,
    origins,
    shell,
    socket,
  }),
  /** A shell whose update can't be looked up, with the reason. */
  Unlisted: (spec: string, from: string, why: string) => ({
    from,
    kind: StepKind.Listed as const,
    spec,
    to: undefined,
    why,
  }),
  /**
   * An update waits for the user's answer on stdin: `accept` makes it, and
   * anything else keeps the version there is.
   */
  Update: (update: ShellUpdate) => ({
    kind: StepKind.Update as const,
    update,
  }),
  /** The update is made. The shell runs it from its next start. */
  Updated: () => ({ kind: StepKind.Updated as const }),
};

export type Step = ReturnType<(typeof Step)[keyof typeof Step]>;

/**
 * Serialize `step` as the line `domicile` reads, like `{"step":"built",...}`.
 * This is the only place that defines the wire format.
 */
export const line = (step: Step): string => {
  switch (step.kind) {
    case StepKind.Resolving: {
      return JSON.stringify({ step: "resolving" });
    }
    case StepKind.Installing: {
      return JSON.stringify({
        packages: step.packages.map(shown),
        step: "installing",
      });
    }
    case StepKind.Bundling: {
      return JSON.stringify({ step: "bundling" });
    }
    case StepKind.Built: {
      return JSON.stringify({
        cached: step.cached,
        module: step.module,
        origins: step.origins,
        package: packageWire(step.shell),
        root: step.root,
        step: "built",
      });
    }
    case StepKind.Evaluated: {
      return JSON.stringify({
        cached: step.cached,
        config: step.config,
        shell: step.shell,
        step: "evaluated",
      });
    }
    case StepKind.Serving: {
      return JSON.stringify({
        module: step.module,
        origins: step.origins,
        package: packageWire(step.shell),
        socket: step.socket,
        step: "serving",
      });
    }
    case StepKind.Installed: {
      return JSON.stringify({
        name: step.shell.name,
        published: step.shell.published,
        publisher: publisherWire(step.shell.publisher),
        step: "installed",
        version: step.shell.version,
      });
    }
    case StepKind.Current: {
      return JSON.stringify({
        spec: step.spec,
        step: "current",
        version: step.version,
        waiting: step.waiting,
      });
    }
    case StepKind.Update: {
      return JSON.stringify({
        ...step.update,
        publisher: publisherChangeWire(step.update.publisher),
        step: "update",
      });
    }
    case StepKind.Updated: {
      return JSON.stringify({ step: "updated" });
    }
    case StepKind.Looking: {
      return JSON.stringify({ step: "looking" });
    }
    case StepKind.Kept: {
      return JSON.stringify({ step: "kept" });
    }
    case StepKind.Listed: {
      return JSON.stringify({
        from: step.from,
        spec: step.spec,
        step: "listed",
        to: step.to,
        why: step.why,
      });
    }
    case StepKind.Failed: {
      return JSON.stringify({ step: "failed", why: shown(step.why) });
    }
  }
};

/** A shell's package as `domicile` reads it. */
const packageWire = (shell: ShellPackage) => ({
  ...shell,
  publisher: publisherWire(shell.publisher),
});

/** `{}` means that nobody can tell who published it. */
const publisherWire = (publisher: Publisher | undefined) =>
  publisher === undefined
    ? undefined
    : { repository: publisher.project?.repository };

const publisherChangeWire = (change: PublisherChange | undefined) => {
  switch (change?.kind) {
    case undefined: {
      return undefined;
    }
    case PublisherChangeKind.Found: {
      return { change: "found", to: change.to };
    }
    case PublisherChangeKind.Lost: {
      return { change: "lost", from: change.from };
    }
    case PublisherChangeKind.Other: {
      return { change: "other", from: change.from, to: change.to };
    }
    case PublisherChangeKind.Same: {
      return { change: "same", to: change.to };
    }
    case PublisherChangeKind.Unknown: {
      return { change: "unknown" };
    }
  }
};

/** Report `step` to what ran the builder. */
export const say = (step: Step): void => {
  process.stdout.write(`${line(step)}\n`);
};
