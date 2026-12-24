import type { ReactNode } from "react";

import type { ConfigDocument, ConfigPath } from "./config-document";
import type { Settings } from "./config-schema";
import type { SystemKeyboard } from "./host";

/** What a settings page reads and changes. */
export type ConfigEditor = {
  settings: Settings;
  /** The config as written, without defaults, for lists edited in place. */
  document: ConfigDocument;
  /**
   * The computer's keyboard, which the desktop types on where the config sets
   * no layout.
   */
  systemKeyboard: SystemKeyboard | undefined;
  /** Why the page cannot change anything, or `undefined` if it can. */
  readOnly: string | undefined;
  /**
   * Writes `value` at `path`. `undefined` removes the key, which is how a
   * setting goes back to its default.
   */
  set: (path: ConfigPath, value: unknown) => void;
  /** Reports a value the page refused, or a change that failed. */
  report: Report;
  /**
   * Whether changes are temporary, laid over a config the desktop cannot
   * write until it restarts.
   */
  temporary: boolean;
};

/** Reports a failure as a toast titled `title`. */
export type Report = (title: string) => (cause: unknown) => void;

/** What every page of config settings takes. */
export type ConfigPageProps = {
  title: string;
  editor: ConfigEditor;
};

/** What a page of config settings that shell options can join takes. */
export type OptionsPageProps = ConfigPageProps & {
  /** The cards of the shell's options that go on the page. */
  shellOptions: ReactNode;
};
