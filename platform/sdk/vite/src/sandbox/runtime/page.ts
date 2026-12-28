// Runs before any package's code in a shell's page: makes what the packages
// share safe to share, and gives each what its policy grants. See
// docs/architecture/RUNTIME-SANDBOX.md#the-shell-page.

import "ses";

import type { Attribution, Unit } from "../attribution";
import { fileOf } from "../attribution";
import { asking, refusing } from "./check";
import { checkedDesktop } from "./desktop";
import { keepExports } from "./exports";
import type { Asked } from "./frames";
import { askInJsx, guardFrames } from "./frames";
import { givePowers } from "./globals";
import { callingUnit, runningUnit, sitesOnStack } from "./who";
import {
  freezePage,
  giveOnWindow,
  keepFromDependencies,
  takePowers,
} from "./window";

/** Put before the bundle's code by the build: see `attribution.ts`. */
declare const __DOMICILE_ATTRIBUTION__: Attribution;

const base = import.meta.url.slice(0, import.meta.url.lastIndexOf("/") + 1);
const origin = new URL("/", base).href;

const who = (): Unit =>
  runningUnit(sitesOnStack(), __DOMICILE_ATTRIBUTION__, base);

const { error } = console;
const ask = asking((line) => {
  error(line);
});
const check = refusing(ask);

const powers = takePowers();
const asked: Asked = new Set();
guardFrames(asked, who, check);

// biome-ignore lint/correctness/noUndeclaredVariables: a global of ses, imported above
repairIntrinsics({
  consoleTaming: "unsafe",
  errorTaming: "unsafe",
  errorTrapping: "none",
  // The page's own policy refuses every `eval`.
  evalTaming: "unsafe-eval",
  localeTaming: "unsafe",
  overrideTaming: "severe",
  regExpTaming: "unsafe",
  reporting: "none",
  stackFiltering: "verbose",
});
// Not in the engine yet, nor what SES keeps: libraries with decorators, such as
// Lit, each add it if it's missing, and can't once it's frozen.
Object.defineProperty(Symbol, "metadata", {
  value: Symbol("Symbol.metadata"),
});
// biome-ignore lint/correctness/noUndeclaredVariables: a global of ses, imported above
hardenIntrinsics();

// Last, as freezing reads the window's members.
keepFromDependencies(who, ask);
givePowers(giveOnWindow, powers, origin, who, check);
freezePage();

/** `main`, a module's `Shell` or an app's `main`, given a checked desktop. */
export const entering = (main: unknown): unknown =>
  typeof main === "function"
    ? (root: unknown, desktop: object) =>
        main(root, checkedDesktop(desktop, origin, who, ask))
    : main;

const { commonJs, units } = __DOMICILE_ATTRIBUTION__;

/** Fixes what the CommonJS module `name` exports, once it has run. */
export const keepModule = (exports: unknown, name: string) => {
  const file = fileOf(name);
  const owner = Object.hasOwn(commonJs, file) ? commonJs[file] : undefined;
  keepExports(exports, owner === undefined ? undefined : units[owner], () =>
    callingUnit(sitesOnStack(), __DOMICILE_ATTRIBUTION__, base),
  );
};

/** A JSX factory that asks, for its caller, for each frame it makes. */
export const askingJsx =
  (jsx: (type: unknown, props: unknown, ...rest: unknown[]) => unknown) =>
  (type: unknown, props: unknown, ...rest: unknown[]): unknown => {
    askInJsx(type, props, asked, who, check);
    return jsx(type, props, ...rest);
  };
