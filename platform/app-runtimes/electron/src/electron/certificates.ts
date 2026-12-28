// Electron's `session.setCertificateVerifyProc`: the app's own check of the
// certificate of each server its session connects to, whatever the engine or
// Node made of it. See "Requests" in docs/architecture/ELECTRON-APPS.md.

import type { z } from "zod";
import type { electronEventSchema } from "../engine-wire-schemas.ts";
import type { ElectronRequest } from "../engine-wire-types.ts";
import type { Certificate, CertificatePrincipal } from "./sign-ins.ts";

/** A certificate the engine asks a session's check about. */
export type IncomingCertificateCheck = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "certificate_check" }
>;

/** The host's answer to one of the engine's questions about a certificate. */
type CertificateCheckAnswer = Extract<
  ElectronRequest,
  { type: "certificate_check_answer" }
>;

/** Electron's `Request` of a certificate check. */
export type CertificateRequest = {
  readonly hostname: string;
  /** As the server sent it. */
  readonly certificate: Certificate;
  /** With the issuers it was checked against. */
  readonly validatedCertificate: Certificate;
  readonly isIssuedByKnownRoot: boolean;
  /** `errorCode` by its name, such as `net::ERR_CERT_AUTHORITY_INVALID`. */
  readonly verificationResult: string;
  readonly errorCode: number;
};

export type CertificateVerifyProc = (
  request: CertificateRequest,
  callback: (...verification: unknown[]) => void,
) => void;

type NodePrincipal = {
  readonly [Field in "C" | "CN" | "L" | "O" | "OU" | "ST"]?:
    | string
    | readonly string[];
};

/** A certificate, as Node's `getPeerCertificate` gives it. */
export type NodeCertificate = {
  readonly fingerprint256: string;
  readonly issuer: NodePrincipal;
  readonly raw: Uint8Array;
  readonly serialNumber: string;
  readonly subject: NodePrincipal;
  readonly valid_from: string;
  readonly valid_to: string;
};

/** A server's certificate and what Node made of it. */
export type NodePeer = {
  /** Leaf first, up to the root when Node has it. */
  readonly chain: readonly NodeCertificate[];
  /** Node's code of what is wrong with it. */
  readonly error: string | undefined;
  readonly hostname: string;
  readonly isKnownRoot: boolean;
};

/**
 * Asks whether to go on with `peer`. `decide` hears the name of the error the
 * connection fails with, or nothing when it goes on.
 */
export type AskCertificate = (
  peer: NodePeer,
  decide: (failure: string | undefined) => void,
) => void;

const OK = 0;
const IO_PENDING = -1;
const FAILED = -2;
/** What an app answers to go by the verification it was told of. */
const USE_RESULT = -3;

/** Chromium's errors an app answers with, by their numbers. */
const NAMES: ReadonlyMap<number, string> = new Map([
  [OK, "net::OK"],
  [FAILED, "net::ERR_FAILED"],
  [-200, "net::ERR_CERT_COMMON_NAME_INVALID"],
  [-201, "net::ERR_CERT_DATE_INVALID"],
  [-202, "net::ERR_CERT_AUTHORITY_INVALID"],
  [-203, "net::ERR_CERT_CONTAINS_ERRORS"],
  [-204, "net::ERR_CERT_NO_REVOCATION_MECHANISM"],
  [-205, "net::ERR_CERT_UNABLE_TO_CHECK_REVOCATION"],
  [-206, "net::ERR_CERT_REVOKED"],
  [-207, "net::ERR_CERT_INVALID"],
  [-208, "net::ERR_CERT_WEAK_SIGNATURE_ALGORITHM"],
  [-210, "net::ERR_CERT_NON_UNIQUE_NAME"],
  [-211, "net::ERR_CERT_WEAK_KEY"],
  [-212, "net::ERR_CERT_NAME_CONSTRAINT_VIOLATION"],
  [-213, "net::ERR_CERT_VALIDITY_TOO_LONG"],
  [-214, "net::ERR_CERTIFICATE_TRANSPARENCY_REQUIRED"],
  [-217, "net::ERR_CERT_KNOWN_INTERCEPTION_BLOCKED"],
]);

const nameOf = (code: number) => NAMES.get(code) ?? "net::ERR_FAILED";

/** Node's codes for a certificate it can't trace to a root, or won't take. */
const NODE_ERRORS: ReadonlyMap<unknown, number> = new Map([
  ["CA_MD_TOO_WEAK", -208],
  ["CERT_CHAIN_TOO_LONG", -202],
  ["CERT_HAS_EXPIRED", -201],
  ["CERT_NOT_YET_VALID", -201],
  ["CERT_REJECTED", -202],
  ["CERT_REVOKED", -206],
  ["CERT_SIGNATURE_FAILURE", -207],
  ["CERT_UNTRUSTED", -202],
  ["DEPTH_ZERO_SELF_SIGNED_CERT", -202],
  ["EE_KEY_TOO_SMALL", -211],
  ["ERR_TLS_CERT_ALTNAME_INVALID", -200],
  ["HOSTNAME_MISMATCH", -200],
  ["INVALID_CA", -202],
  ["INVALID_PURPOSE", -207],
  ["PATH_LENGTH_EXCEEDED", -202],
  ["SELF_SIGNED_CERT_IN_CHAIN", -202],
  ["UNABLE_TO_GET_ISSUER_CERT", -202],
  ["UNABLE_TO_GET_ISSUER_CERT_LOCALLY", -202],
  ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", -202],
]);

/** Chromium's name for Node's `code` of a certificate's failure, if it is one. */
export const nameOfNodeError = (code: unknown): string | undefined => {
  const error = NODE_ERRORS.get(code);
  return error === undefined ? undefined : nameOf(error);
};

/** How long Chromium keeps a certificate's answer, and how many of them. */
const KEPT_FOR = 30 * 60 * 1000;
const KEPT = 256;

/** A session's certificate checks, whose answers hold as Chromium's do. */
export const createCertificateChecks = (now: () => number = Date.now) => {
  let proc: CertificateVerifyProc | null = null;
  const answers = new Map<string, { code: number; until: number }>();

  /**
   * Has the app check `request`; `decide` hears its verification: 0, an error
   * or USE_RESULT. It is asked once of each certificate and host. One that
   * throws or never answers leaves the connection waiting, as in Electron.
   */
  const check = (
    request: CertificateRequest,
    decide: (code: number) => void,
  ) => {
    const key = [request.hostname, ...fingerprintsOf(request.certificate)].join(
      " ",
    );
    const kept = answers.get(key);
    if (kept !== undefined && kept.until > now()) {
      decide(kept.code);
    } else if (proc === null) {
      decide(USE_RESULT);
    } else {
      proc(
        request,
        once((verification) => {
          const code = codeOf(verification);
          answers.delete(key);
          answers.set(key, { code, until: now() + KEPT_FOR });
          const [oldest] = answers.keys();
          if (answers.size > KEPT && oldest !== undefined) {
            answers.delete(oldest);
          }
          decide(code);
        }),
      );
    }
  };

  const ask: AskCertificate = (peer, decide) => {
    const request = requestOf(peer);
    check(request, (answer) => {
      const code = answer === USE_RESULT ? request.errorCode : answer;
      decide(code === OK ? undefined : nameOf(code));
    });
  };

  return {
    ask,
    check,
    set: (next: CertificateVerifyProc | null) => {
      if (next !== null && typeof next !== "function") {
        throw new TypeError("Must pass null or function");
      }
      proc = next;
    },
  };
};

/** The app's callback, refusing what Electron's refuses. */
const once = (heard: (verification: number) => void) => {
  let called = false;
  return (...verification: unknown[]) => {
    const [value] = verification;
    if (called) {
      throw new Error("One-time callback was called more than once");
    } else if (verification.length === 0) {
      throw new TypeError("Insufficient number of arguments.");
    } else if (typeof value !== "number" || (value | 0) !== value) {
      throw new TypeError(
        `Error processing argument at index 0, conversion failure from ${String(value)}`,
      );
    } else {
      called = true;
      heard(value);
    }
  };
};

/**
 * The error an app's `verification` stands for. Chromium's are all below 0,
 * and one of them says there is no answer yet.
 */
const codeOf = (verification: number) =>
  verification > OK || verification === IO_PENDING ? FAILED : verification;

/** Answers the engine's question about a certificate as `checks` decide it. */
export const answerCertificateCheck = (
  checks: ReturnType<typeof createCertificateChecks>,
  incoming: IncomingCertificateCheck,
  send: (message: CertificateCheckAnswer) => void,
) => {
  checks.check(
    {
      certificate: nested(incoming.chain),
      errorCode: incoming.error_code,
      hostname: incoming.hostname,
      isIssuedByKnownRoot: incoming.known_root,
      validatedCertificate: nested(incoming.validated_chain),
      verificationResult: incoming.error,
    },
    (code) => {
      send({
        ask: incoming.ask,
        result: code,
        type: "certificate_check_answer",
      });
    },
  );
};

const fingerprintsOf = ({ fingerprint, issuerCert }: Certificate): string[] => [
  fingerprint,
  ...(issuerCert === undefined ? [] : fingerprintsOf(issuerCert)),
];

/** `peer` as Electron tells an app of it. */
const requestOf = ({
  chain,
  error,
  hostname,
  isKnownRoot,
}: NodePeer): CertificateRequest => {
  // Of a certificate it doesn't know, Node says so and no more.
  const errorCode = error === undefined ? OK : (NODE_ERRORS.get(error) ?? -207);
  const validated = chain.map(certificateOf);
  // Node adds the root it went by to what the server sent.
  const sent =
    errorCode === OK && validated.length > 1
      ? validated.slice(0, -1)
      : validated;
  return {
    certificate: nested(sent),
    errorCode,
    hostname,
    isIssuedByKnownRoot: errorCode === OK && isKnownRoot,
    validatedCertificate: nested(validated),
    verificationResult: nameOf(errorCode),
  };
};

/** A chain, leaf first, as Electron's nested Certificate. */
export const nested = (chain: readonly Certificate[]): Certificate => {
  const [leaf, ...issuers] = chain;
  if (leaf === undefined) {
    throw new Error("a certificate chain has no certificate");
  } else {
    return issuers.length === 0
      ? leaf
      : { ...leaf, issuerCert: nested(issuers) };
  }
};

const certificateOf = (certificate: NodeCertificate): Certificate => {
  const issuer = principalOf(certificate.issuer);
  const subject = principalOf(certificate.subject);
  return {
    data: pemOf(certificate.raw),
    fingerprint: `sha256/${Buffer.from(certificate.fingerprint256.replaceAll(":", ""), "hex").toString("base64")}`,
    issuer,
    issuerName: displayNameOf(issuer),
    // As it is encoded: a leading zero keeps a high first bit from its sign.
    serialNumber: /^[89A-F]/.test(certificate.serialNumber)
      ? `00${certificate.serialNumber}`
      : certificate.serialNumber,
    subject,
    subjectName: displayNameOf(subject),
    validExpiry: Date.parse(certificate.valid_to) / 1000,
    validStart: Date.parse(certificate.valid_from) / 1000,
  };
};

const principalOf = (principal: NodePrincipal): CertificatePrincipal => ({
  commonName: firstOf(principal.CN),
  country: firstOf(principal.C),
  locality: firstOf(principal.L),
  organizations: [principal.O ?? []].flat(),
  organizationUnits: [principal.OU ?? []].flat(),
  state: firstOf(principal.ST),
});

const firstOf = (field: string | readonly string[] | undefined) =>
  [field ?? []].flat()[0] ?? "";

/** Chromium's name to show for a principal. */
const displayNameOf = (principal: CertificatePrincipal) =>
  [
    principal.commonName,
    ...principal.organizations,
    ...principal.organizationUnits,
  ].find((name) => name !== "") ?? "";

const pemOf = (der: Uint8Array) =>
  [
    "-----BEGIN CERTIFICATE-----",
    ...(Buffer.from(der)
      .toString("base64")
      .match(/.{1,64}/g) ?? []),
    "-----END CERTIFICATE-----",
    "",
  ].join("\n");
