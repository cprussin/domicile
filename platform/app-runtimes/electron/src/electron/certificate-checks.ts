// The app's own check of its pages' certificates, Electron's
// `session.setCertificateVerifyProc`. The engine checks each certificate
// first and then asks the app, which has the last word. See "Requests" in
// docs/architecture/ELECTRON-APPS.md.

import type { z } from "zod";
import type { electronEventSchema } from "../engine-wire-schemas.ts";
import type { ElectronRequest } from "../engine-wire-types.ts";
import type { Certificate } from "./sign-ins.ts";
import { certificateOf } from "./sign-ins.ts";

/** Electron's `Request`, what a check is asked. */
export type CertificateVerifyRequest = {
  readonly hostname: string;
  /** The chain the server sent. */
  readonly certificate: Certificate;
  /** The chain the engine built to check it. */
  readonly validatedCertificate: Certificate;
  readonly isIssuedByKnownRoot: boolean;
  /** "net::OK", or the name of what the engine found wrong. */
  readonly verificationResult: string;
  readonly errorCode: number;
};

/**
 * `callback` takes 0 to accept the certificate, -3 for the engine's own
 * result, and any other to refuse it: a certificate's net error as itself,
 * the rest as net::ERR_FAILED.
 */
export type CertificateVerifyProc = (
  request: CertificateVerifyRequest,
  callback: (verificationResult: number) => void,
) => void;

export type SetCertificateVerifyProc = (
  proc: CertificateVerifyProc | null,
) => void;

/** A certificate the engine asks a session's check about. */
export type IncomingCertificateCheck = Extract<
  z.infer<typeof electronEventSchema>,
  { readonly type: "certificate_check" }
>;

export type CertificateCheckMessage = Extract<
  ElectronRequest,
  {
    readonly type: "certificate_check_handler" | "certificate_check_answer";
  }
>;

/** net::ERR_FAILED, which refuses a certificate. */
const REFUSED = -2;
/** net::ERR_ABORTED, which Electron reads as "the engine's own result". */
const ENGINES_OWN = -3;

/** The checks of an app's sessions. `send` tells the engine of them. */
export const createCertificateChecks = (
  send: (message: CertificateCheckMessage) => void,
) => {
  /** By partition. */
  const procs = new Map<string, CertificateVerifyProc>();

  const forSession =
    (session: string): SetCertificateVerifyProc =>
    (proc) => {
      if (proc === null) {
        procs.delete(session);
      } else if (typeof proc === "function") {
        procs.set(session, proc);
      } else {
        throw new TypeError("Must pass null or function");
      }
      send({
        handle: proc !== null,
        session,
        type: "certificate_check_handler",
      });
    };

  const hear = (incoming: IncomingCertificateCheck) => {
    let answered = false;
    const answer = (result: number) => {
      if (!answered) {
        answered = true;
        send({ ask: incoming.ask, result, type: "certificate_check_answer" });
      }
    };
    const proc = procs.get(incoming.session);
    if (proc === undefined) {
      // Taken away as the engine asked.
      answer(ENGINES_OWN);
    } else {
      try {
        proc(
          {
            certificate: certificateOf(incoming.chain),
            errorCode: incoming.error_code,
            hostname: incoming.hostname,
            isIssuedByKnownRoot: incoming.known_root,
            validatedCertificate: certificateOf(incoming.validated_chain),
            verificationResult: incoming.error,
          },
          (result) => {
            if (isInt32(result)) {
              answer(result);
            } else {
              answer(REFUSED);
              throw new TypeError(
                `setCertificateVerifyProc's callback takes an integer, not ${String(result)}`,
              );
            }
          },
        );
      } catch (error) {
        // An app that fails to check a certificate hasn't accepted it.
        answer(REFUSED);
        throw error;
      }
    }
  };

  return { forSession, hear };
};

/** Whether `value`, any an app's JavaScript gives, is a 32-bit integer. */
const isInt32 = (value: number) => (value | 0) === value;
