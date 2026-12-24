// What the form can do with the desktop's config: edit a writable JSON
// config, or show the settings of one it cannot write and say why.

import type { Result } from "@cprussin/option-result";

import type { ConfigDocument } from "./config-document";
import { parseDocument } from "./config-document";
import type { Settings } from "./config-schema";
import { readSettings } from "./config-schema";
import type { HostFile, SettingsFiles, SystemKeyboard } from "./host";
import { onSystemKeyboard } from "./keyboard";

/** A config module, which the builder evaluates to JSON. */
const MODULE = /\.(ts|tsx|js|mjs)$/;

export enum ConfigKind {
  /** The desktop runs the defaults. */
  None,
  /** A JSON config, writable or not. */
  Json,
  /** A config module, shown as the JSON it evaluated to. */
  Module,
  /** A config that does not parse. */
  Unreadable,
}

/** A config the form can show. */
type ReadConfig = {
  document: ConfigDocument;
  settings: Settings;
  /** The computer's keyboard, which the settings fall back on. */
  systemKeyboard: SystemKeyboard | undefined;
};

export const ConfigState = {
  Json: (file: HostFile, read: ReadConfig) => ({
    ...read,
    file,
    kind: ConfigKind.Json as const,
  }),
  Module: (path: string, read: ReadConfig) => ({
    ...read,
    kind: ConfigKind.Module as const,
    path,
  }),
  None: (read: ReadConfig) => ({
    ...read,
    kind: ConfigKind.None as const,
  }),
  Unreadable: (path: string, why: string) => ({
    kind: ConfigKind.Unreadable as const,
    path,
    settings: undefined,
    why,
  }),
};

export type ConfigState = ReturnType<
  (typeof ConfigState)[keyof typeof ConfigState]
>;

/** `document` read, or where it does not fit the schema. */
export const readConfig = (
  document: ConfigDocument,
  systemKeyboard: SystemKeyboard | undefined,
): Result<ReadConfig, string> =>
  readSettings(document).map((settings) => ({
    document,
    settings: onSystemKeyboard(document, settings, systemKeyboard),
    systemKeyboard,
  }));

/** The config `files` hold, read for the form. */
export const configState = (files: SettingsFiles): ConfigState => {
  const { config, systemKeyboard } = files;
  if (config === undefined) {
    return readConfig({}, systemKeyboard).match({
      Err: (why) => {
        throw new Error(`The defaults do not fit the schema: ${why}`);
      },
      Ok: ConfigState.None,
    });
  } else if (MODULE.test(config.path)) {
    return moduleState(config.path, files.evaluated, systemKeyboard);
  } else {
    return parseDocument(config.text)
      .andThen((document) =>
        readConfig(document, systemKeyboard).map((read) =>
          ConfigState.Json(config, read),
        ),
      )
      .match<ConfigState>({
        Err: (why) => ConfigState.Unreadable(config.path, why),
        Ok: (state) => state,
      });
  }
};

/** A module config, read from the JSON it evaluated to, if it did. */
const moduleState = (
  path: string,
  evaluated: string | undefined,
  systemKeyboard: SystemKeyboard | undefined,
): ConfigState => {
  if (evaluated === undefined) {
    return ConfigState.Unreadable(
      path,
      "the desktop started without it, because of a mistake in it.",
    );
  } else {
    return parseDocument(evaluated)
      .andThen((document) =>
        readConfig(document, systemKeyboard).map((read) =>
          ConfigState.Module(path, read),
        ),
      )
      .match<ConfigState>({
        Err: (why) => ConfigState.Unreadable(path, why),
        Ok: (state) => state,
      });
  }
};

/** Why the form cannot change `state`'s settings, or `undefined` if it can. */
export const whyReadOnly = (state: ConfigState): string | undefined => {
  switch (state.kind) {
    case ConfigKind.None:
      return "This desktop has no config file, so it runs the defaults. Start it with one to change them here.";
    case ConfigKind.Module:
      return `${state.path} is code. Change these settings in it, under Advanced.`;
    case ConfigKind.Unreadable:
      return `${state.path} can't be read: ${state.why}`;
    case ConfigKind.Json:
      return state.file.writable
        ? undefined
        : "These settings come from your config file, which can't be changed here. Change them where the file is made, such as your home-manager config.";
  }
};
