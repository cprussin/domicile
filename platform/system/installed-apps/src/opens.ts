// Whether opening a file would run anything, before opening it, so a shell
// can say when nothing would.

import type { Result } from "@cprussin/option-result";
import { Err, Ok } from "@cprussin/option-result";
import type { SystemError } from "@domicile-desktop/sdk/system";
import { SystemErrorKind } from "@domicile-desktop/sdk/system";
import type { AppsDesktop } from "./apps-desktop";

/**
 * Whether an installed application opens `path`, which is relative to home or
 * absolute. None opens a file that is gone.
 */
export const opens = async (
  { apps }: Pick<AppsDesktop, "apps">,
  path: string,
): Promise<Result<boolean, SystemError>> =>
  (await apps.openers(path)).match<Result<boolean, SystemError>>({
    Err: (error) =>
      error.kind === SystemErrorKind.NotFound ? Ok(false) : Err(error),
    Ok: ({ openers }) => Ok(openers.length > 0),
  });

/**
 * That no app opens the file `name`, for a shell to say so, naming the kind
 * of file by its extension.
 */
export const nothingOpens = (name: string): string =>
  `No app on this computer can open ${kindOf(name)}.`;

/**
 * That no app is set up for the file `name`, over a list of every app, naming
 * the kind of file by its extension.
 */
export const pickAnyApp = (name: string): string =>
  `No app is set up for ${kindOf(name)}. Pick any app to try.`;

/** The kind of file `name` is, as ".kra files", or "this file" without one. */
const kindOf = (name: string): string => {
  const base = name.slice(name.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot <= 0 || dot === base.length - 1
    ? "this file"
    : `${base.slice(dot).toLowerCase()} files`;
};
