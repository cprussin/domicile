// Electron's setProxy, of a session and of the app. The engine takes no proxy
// from an app yet, so one it names is refused rather than dropped: an app
// would show itself as proxied while its pages go out directly.

/** Electron's `ProxyConfig`. */
export type ProxyConfig = {
  readonly mode?:
    | "direct"
    | "auto_detect"
    | "pac_script"
    | "fixed_servers"
    | "system";
  readonly pacScript?: string;
  readonly proxyRules?: string;
  readonly proxyBypassRules?: string;
};

export const setProxy = (config: ProxyConfig): Promise<void> =>
  namesProxy(config)
    ? Promise.reject(
        new Error(
          "Domicile's engine takes no proxy from an app yet, so its pages would go out without this one",
        ),
      )
    : Promise.resolve();

/** Whether `config` names a proxy; without a `mode`, either key gives one. */
const namesProxy = ({ mode, pacScript = "", proxyRules = "" }: ProxyConfig) =>
  (pacScript !== "" && [undefined, "pac_script"].includes(mode)) ||
  (namesServer(proxyRules) && [undefined, "fixed_servers"].includes(mode));

const namesServer = (proxyRules: string) =>
  !["", "direct://"].includes(proxyRules.trim());
