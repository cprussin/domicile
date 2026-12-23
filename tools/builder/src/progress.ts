// The builder's progress output: one JSON line per step on stdout, which
// `domicile` shows as a progress bar.

import { shown } from "./said";

/** The kind of step a line reports. */
export enum StepKind {
  Resolving,
  Installing,
  Bundling,
  Built,
  Evaluated,
  Serving,
  Failed,
}

/** The package a shell is: what the user ran, and what its package lists. */
export type ShellPackage = {
  /** What its `package.json` calls itself, if anything. */
  name: string | undefined;
  /** `undefined` means it has no list; `domicile` decides what that allows. */
  permissions: readonly string[] | undefined;
  /** Why it wants what it lists, in its own words. */
  reasons: Readonly<Record<string, string>>;
  /** A package's spec, or what `specOf` says of an entry. */
  spec: string;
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
  /** Installing the packages the entry imports that the project lacks. */
  Installing: (packages: readonly string[]) => ({
    kind: StepKind.Installing as const,
    packages,
  }),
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
        package: step.shell,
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
        package: step.shell,
        socket: step.socket,
        step: "serving",
      });
    }
    case StepKind.Failed: {
      return JSON.stringify({ step: "failed", why: shown(step.why) });
    }
  }
};

/** Report `step` to what ran the builder. */
export const say = (step: Step): void => {
  process.stdout.write(`${line(step)}\n`);
};
