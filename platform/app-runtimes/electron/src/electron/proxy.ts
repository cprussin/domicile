// Electron's setProxy, of a session and of the app.

import type { ProxyMode } from "../engine-wire-types.ts";

/** Electron's `ProxyConfig`. */
export type ProxyConfig = {
  readonly mode?: ProxyMode;
  readonly pacScript?: string;
  readonly proxyRules?: string;
  readonly proxyBypassRules?: string;
};

/** What the engine takes of a `ProxyConfig`, whose mode it always names. */
export type EngineProxy = {
  readonly bypass_rules?: string;
  readonly mode: ProxyMode;
  readonly pac_script?: string;
  readonly proxy_rules?: string;
};

const MODES: readonly string[] = [
  "direct",
  "auto_detect",
  "pac_script",
  "fixed_servers",
  "system",
] satisfies ProxyMode[];

const isMode = (mode: string): mode is ProxyMode => MODES.includes(mode);

/** Electron passes over what is no string. */
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

/** `config` as the engine takes it; throws for a mode Electron doesn't know. */
export const engineProxyOf = (config: ProxyConfig = {}): EngineProxy => {
  const pacScript = textOf(config.pacScript);
  // Without a mode, a script goes before the rules.
  const unnamed = pacScript === "" ? "fixed_servers" : "pac_script";
  const named = typeof config.mode === "string" ? config.mode : unnamed;
  if (!isMode(named)) {
    throw new Error(
      "Invalid mode, must be one of direct, auto_detect, pac_script, fixed_servers or system",
    );
  } else if (named === "pac_script") {
    return { mode: named, pac_script: pacScript };
  } else if (named === "fixed_servers") {
    return {
      bypass_rules: textOf(config.proxyBypassRules),
      mode: named,
      proxy_rules: textOf(config.proxyRules),
    };
  } else {
    return { mode: named };
  }
};

/**
 * app.setProxy, for the requests no session makes: a utility process's `net`.
 * Those go out through Node.js, which takes no proxy from the app yet, so one
 * it names is refused rather than dropped: an app would show itself as proxied
 * while they go out directly.
 */
export const setAppProxy = (config?: ProxyConfig): Promise<void> =>
  new Promise((resolve) => {
    if (namesProxy(engineProxyOf(config))) {
      throw new Error(
        "Domicile takes no proxy for an app's utility processes yet, so their requests would go out without this one",
      );
    } else {
      resolve();
    }
  });

const namesProxy = ({ pac_script = "", proxy_rules = "" }: EngineProxy) =>
  pac_script !== "" || !["", "direct://"].includes(proxy_rules.trim());
