// Electron's `session.setSSLConfig`: the TLS a session's connections may use.
// See "Requests" in docs/architecture/ELECTRON-APPS.md.

import type { ElectronRequest } from "../engine-wire-types.ts";

/** Electron's `SSLConfigConfig`. */
export type SSLConfig = {
  readonly disabledCipherSuites?: readonly number[];
  readonly maxVersion?: SSLVersion;
  readonly minVersion?: SSLVersion;
};

type SSLVersion = "tls1" | "tls1.1" | "tls1.2" | "tls1.3";

/** What the engine takes of an `SSLConfig`. */
export type EngineSSLConfig = Omit<
  Extract<ElectronRequest, { type: "set_ssl_config" }>,
  "session" | "type"
>;

/** What Node's `tls.connect` takes of one. */
export type NodeTLS = {
  /** What Node's own list of ciphers ends with: those it goes without. */
  readonly ciphers: string;
  readonly maxVersion?: "TLSv1.2" | "TLSv1.3";
  readonly minVersion?: "TLSv1.2" | "TLSv1.3";
};

/** The engine's name of each, but those older than any it has. */
const ENGINE_VERSIONS = {
  tls1: undefined,
  "tls1.1": undefined,
  "tls1.2": "tls1_2",
  "tls1.3": "tls1_3",
} as const;

const engineVersionOf = (version: SSLVersion | undefined) => {
  if (version !== undefined && !Object.hasOwn(ENGINE_VERSIONS, version)) {
    throw new TypeError(
      `not a TLS version Electron names: ${JSON.stringify(version)}`,
    );
  }
  return version && ENGINE_VERSIONS[version];
};

const isCipherSuite = (suite: number) =>
  Number.isInteger(suite) && suite >= 0 && suite <= 0xff_ff;

/**
 * `config` as the engine takes it. Throws when it leaves only versions older
 * than the engine's, TLS 1.2 and 1.3, so an app never believes it has them.
 */
export const engineSSLConfigOf = ({
  disabledCipherSuites = [],
  maxVersion,
  minVersion,
}: SSLConfig): EngineSSLConfig => {
  const max = engineVersionOf(maxVersion);
  const min = engineVersionOf(minVersion);
  if (maxVersion !== undefined && max === undefined) {
    throw new Error(
      `Domicile's engine has TLS 1.2 and 1.3, and none as old as ${maxVersion}`,
    );
  }
  if (min === "tls1_3" && max === "tls1_2") {
    throw new Error("minVersion must not be newer than maxVersion");
  }
  if (!disabledCipherSuites.every(isCipherSuite)) {
    throw new TypeError(
      `disabledCipherSuites must be numbers from 0 to 65535: ${JSON.stringify(disabledCipherSuites)}`,
    );
  }
  return {
    disabled_cipher_suites: [...disabledCipherSuites],
    ...(max !== undefined && { max_version: max }),
    ...(min !== undefined && { min_version: min }),
  };
};

/**
 * OpenSSL's names of the TLS 1.2 ciphers Node has. TLS 1.3's can't be turned
 * off, in Node or the engine.
 */
const CIPHERS: ReadonlyMap<number, string> = new Map([
  [0x00_2f, "AES128-SHA"],
  [0x00_35, "AES256-SHA"],
  [0x00_9c, "AES128-GCM-SHA256"],
  [0x00_9d, "AES256-GCM-SHA384"],
  [0xc0_09, "ECDHE-ECDSA-AES128-SHA"],
  [0xc0_0a, "ECDHE-ECDSA-AES256-SHA"],
  [0xc0_13, "ECDHE-RSA-AES128-SHA"],
  [0xc0_14, "ECDHE-RSA-AES256-SHA"],
  [0xc0_2b, "ECDHE-ECDSA-AES128-GCM-SHA256"],
  [0xc0_2c, "ECDHE-ECDSA-AES256-GCM-SHA384"],
  [0xc0_2f, "ECDHE-RSA-AES128-GCM-SHA256"],
  [0xc0_30, "ECDHE-RSA-AES256-GCM-SHA384"],
  [0xcc_a8, "ECDHE-RSA-CHACHA20-POLY1305"],
  [0xcc_a9, "ECDHE-ECDSA-CHACHA20-POLY1305"],
]);

const NODE_VERSIONS = { tls1_2: "TLSv1.2", tls1_3: "TLSv1.3" } as const;

/** `config` for the requests the app sends itself, through Node. */
export const nodeTLSOf = ({
  disabled_cipher_suites,
  max_version,
  min_version,
}: EngineSSLConfig): NodeTLS => ({
  ciphers: disabled_cipher_suites
    .flatMap((suite) => CIPHERS.get(suite) ?? [])
    .map((name) => `:!${name}`)
    .join(""),
  ...(max_version !== undefined && { maxVersion: NODE_VERSIONS[max_version] }),
  ...(min_version !== undefined && { minVersion: NODE_VERSIONS[min_version] }),
});
