import { describe, expect, it } from "bun:test";

import type {
  CertificateCheckMessage,
  CertificateVerifyRequest,
  IncomingCertificateCheck,
} from "./certificate-checks.ts";
import { createCertificateChecks } from "./certificate-checks.ts";

const certificate = (
  commonName: string,
): IncomingCertificateCheck["chain"][number] => {
  const principal = {
    commonName,
    country: "",
    locality: "",
    organizations: [],
    organizationUnits: [],
    state: "",
  };
  return {
    data: "-----BEGIN CERTIFICATE-----\n...",
    fingerprint: `sha256/${commonName}`,
    issuer: principal,
    issuerName: commonName,
    serialNumber: "01",
    subject: principal,
    subjectName: commonName,
    validExpiry: 2,
    validStart: 1,
  };
};

const check = (
  more: Partial<IncomingCertificateCheck> = {},
): IncomingCertificateCheck => ({
  ask: 7,
  chain: [certificate("a.test"), certificate("sent")],
  error: "net::ERR_CERT_AUTHORITY_INVALID",
  error_code: -202,
  hostname: "a.test",
  known_root: false,
  session: "persist:a",
  type: "certificate_check",
  validated_chain: [certificate("a.test"), certificate("built")],
  ...more,
});

const setUp = () => {
  const sent: CertificateCheckMessage[] = [];
  const checks = createCertificateChecks((message) => sent.push(message));
  return { checks, sent, setProc: checks.forSession("persist:a") };
};

const answer = (result: number): CertificateCheckMessage => ({
  ask: 7,
  result,
  type: "certificate_check_answer",
});

describe(createCertificateChecks, () => {
  it("says when a session's check is set and taken away", () => {
    const { sent, setProc } = setUp();

    setProc(() => undefined);
    setProc(null);

    expect(sent).toEqual([
      { handle: true, session: "persist:a", type: "certificate_check_handler" },
      {
        handle: false,
        session: "persist:a",
        type: "certificate_check_handler",
      },
    ]);
  });

  it("throws on what is neither a function nor null, and keeps the check", () => {
    const { checks, sent, setProc } = setUp();
    setProc((_request, callback) => {
      callback(-2);
    });
    sent.length = 0;

    for (const wrong of [undefined, 0, "", {}]) {
      expect(() => {
        // What an app's JavaScript may pass.
        setProc(wrong as unknown as null);
      }).toThrow(new TypeError("Must pass null or function"));
    }
    checks.hear(check());

    expect(sent).toEqual([answer(-2)]);
  });

  it("gives the check Electron's request, and its answer to the engine", () => {
    const { checks, sent, setProc } = setUp();
    const heard: CertificateVerifyRequest[] = [];
    setProc((request, callback) => {
      heard.push(request);
      callback(0);
    });
    sent.length = 0;

    checks.hear(check());

    expect(heard).toEqual([
      {
        certificate: {
          ...certificate("a.test"),
          issuerCert: certificate("sent"),
        },
        errorCode: -202,
        hostname: "a.test",
        isIssuedByKnownRoot: false,
        validatedCertificate: {
          ...certificate("a.test"),
          issuerCert: certificate("built"),
        },
        verificationResult: "net::ERR_CERT_AUTHORITY_INVALID",
      },
    ]);
    expect(sent).toEqual([answer(0)]);
  });

  it("takes an answer given later, and only the first", async () => {
    const { checks, sent, setProc } = setUp();
    const { promise, resolve } = Promise.withResolvers<undefined>();
    setProc((_request, callback) => {
      void promise.then(() => {
        callback(-3);
        callback(0);
      });
    });
    sent.length = 0;

    checks.hear(check());
    expect(sent).toEqual([]);
    resolve(undefined);
    await promise;

    expect(sent).toEqual([answer(-3)]);
  });

  it("asks each session's own check only", () => {
    const { checks, sent, setProc } = setUp();
    setProc((_request, callback) => {
      callback(-2);
    });
    checks.forSession("")((_request, callback) => {
      callback(0);
    });
    sent.length = 0;

    checks.hear(check({ session: "" }));

    expect(sent).toEqual([answer(0)]);
  });

  it("refuses the certificate when the check throws", () => {
    const { checks, sent, setProc } = setUp();
    setProc(() => {
      throw new Error("the app's");
    });
    sent.length = 0;

    expect(() => {
      checks.hear(check());
    }).toThrow("the app's");

    expect(sent).toEqual([answer(-2)]);
  });

  it("refuses the certificate when the answer isn't a 32-bit integer", () => {
    for (const wrong of [
      undefined,
      null,
      true,
      "0",
      0.5,
      Number.NaN,
      2 ** 32,
    ]) {
      const { checks, sent, setProc } = setUp();
      setProc((_request, callback) => {
        // What an app's JavaScript may pass.
        callback(wrong as number);
      });
      sent.length = 0;

      expect(() => {
        checks.hear(check());
      }).toThrow("takes an integer");

      expect(sent).toEqual([answer(-2)]);
    }
  });

  it("leaves a certificate to the engine once the check is taken away", () => {
    const { checks, sent, setProc } = setUp();
    setProc(() => undefined);
    setProc(null);
    sent.length = 0;

    checks.hear(check());

    expect(sent).toEqual([answer(-3)]);
  });
});
