// The electron modules only a page with Node has, `shell` and `clipboard`.
// The engine's preload bootstrap (electron_preload.cc) sends each call here
// over the page's IPC, and the app's own modules carry it out.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import { z } from "zod";

/** The IPC channel the bootstrap calls on, which no app names. */
export const MODULES_CHANNEL = "$domicile:electron";

type Method = (...args: never[]) => unknown;

/** The app's modules, by name, with the methods a page may call. */
export type RendererModules = Readonly<
  Record<string, Readonly<Record<string, unknown>>>
>;

/** A page's call: the module, its method and its arguments. */
const Call = z.tuple([z.string(), z.string()]).rest(z.unknown());

/** Answers the calls pages with Node make on `modules`. */
export const createRendererModules = (modules: RendererModules) => ({
  /**
   * The answer to `page`'s call, or undefined when `channel` is the app's.
   * A sandboxed page is refused: its preload may give the page every channel,
   * and Electron gives it neither module.
   */
  answer: (
    page: { readonly hasNode: boolean },
    channel: string,
    args: readonly unknown[],
  ): Promise<Result<{ readonly result: unknown }, string>> | undefined => {
    if (channel === MODULES_CHANNEL) {
      const asked = Call.safeParse(args);
      if (!asked.success) {
        return Promise.resolve(Err("a call names a module and its method"));
      }
      const [module, method, ...given] = asked.data;
      return page.hasNode
        ? call(modules, module, method, given)
        : Promise.resolve(Err(`a sandboxed page has no ${module}.${method}`));
    } else {
      return undefined;
    }
  },
});

const call = async (
  modules: RendererModules,
  module: string,
  method: string,
  args: readonly unknown[],
): Promise<Result<{ readonly result: unknown }, string>> => {
  const run = new Map(
    Object.entries(new Map(Object.entries(modules)).get(module) ?? {}),
  ).get(method);
  if (isMethod(run)) {
    try {
      return Ok({ result: await run(...(args as never[])) });
    } catch (error) {
      // The page's promise fails with it, or its call throws it.
      return Err(error instanceof Error ? error.message : String(error));
    }
  } else {
    return Err(`electron has no ${module}.${method} for a page`);
  }
};

const isMethod = (value: unknown): value is Method =>
  typeof value === "function";
