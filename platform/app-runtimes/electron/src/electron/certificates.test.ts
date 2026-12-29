import { describe, expect, it } from "bun:test";
import type { CertificateRequest, NodePeer } from "./certificates.ts";
import {
  answerCertificateCheck,
  createCertificateChecks,
  nameOfNodeError,
} from "./certificates.ts";

/** A certificate of `name`'s, as Node gives it. */
const nodeCertificate = (name: string, serialNumber = "7438C0") => ({
  fingerprint256: Buffer.from(name).toString("hex").toUpperCase(),
  issuer: { CN: "Test Root" },
  raw: Buffer.from(name.padEnd(60, ".")),
  serialNumber,
  subject: { CN: name },
  valid_from: "Dec 27 04:13:36 2026 GMT",
  valid_to: "Jul 15 04:13:36 2027 GMT",
});

const peer = (over: Partial<NodePeer> = {}): NodePeer => ({
  chain: [nodeCertificate("leaf")],
  error: "DEPTH_ZERO_SELF_SIGNED_CERT",
  hostname: "127.0.0.1",
  isKnownRoot: false,
  ...over,
});

/** Checks with an app's proc that answers `verification`, and what was asked. */
const answering = (verification: number, now?: () => number) => {
  const checks = createCertificateChecks(now);
  const asked: CertificateRequest[] = [];
  checks.set((request, callback) => {
    asked.push(request);
    callback(verification);
  });
  return { asked, checks };
};

/** What `checks` decide of `about`: a failure's name, or none. */
const decided = (
  checks: ReturnType<typeof createCertificateChecks>,
  about = peer(),
) => {
  const heard: (string | undefined)[] = [];
  checks.ask(about, (failure) => {
    heard.push(failure);
  });
  return heard;
};

describe("a session's certificate checks", () => {
  // Each as Electron 45 answers it.
  for (const [verification, failure] of [
    [0, undefined],
    [-2, "net::ERR_FAILED"],
    [-3, "net::ERR_CERT_AUTHORITY_INVALID"],
    [-201, "net::ERR_CERT_DATE_INVALID"],
    [5, "net::ERR_FAILED"],
    [-1, "net::ERR_FAILED"],
    [-9999, "net::ERR_FAILED"],
  ] as const) {
    it(`answers ${verification} with ${failure ?? "the connection"}`, () => {
      const { checks } = answering(verification);

      expect(decided(checks)).toEqual([failure]);
    });
  }

  it("tells the app of the certificate as Electron does", () => {
    const { asked, checks } = answering(0);

    decided(
      checks,
      peer({
        chain: [
          {
            ...nodeCertificate("leaf", "AB01"),
            issuer: { O: "Test Org", OU: "Only Unit" },
            subject: { C: "US", CN: "leaf.test", O: "Leaf, Inc." },
          },
          {
            ...nodeCertificate("root"),
            subject: {
              C: "US",
              CN: "Test Root",
              L: "Bend",
              O: "Test Org",
              OU: ["Unit A", "Unit B"],
              ST: "Oregon",
            },
          },
        ],
        error: undefined,
        isKnownRoot: true,
      }),
    );

    const leaf = {
      data: "-----BEGIN CERTIFICATE-----\nbGVhZi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4u\nLi4uLi4uLi4uLi4u\n-----END CERTIFICATE-----\n",
      fingerprint: "sha256/bGVhZg==",
      issuer: {
        commonName: "",
        country: "",
        locality: "",
        organizations: ["Test Org"],
        organizationUnits: ["Only Unit"],
        state: "",
      },
      issuerName: "Test Org",
      serialNumber: "00AB01",
      subject: {
        commonName: "leaf.test",
        country: "US",
        locality: "",
        organizations: ["Leaf, Inc."],
        organizationUnits: [],
        state: "",
      },
      subjectName: "leaf.test",
      validExpiry: 1_815_624_816,
      validStart: 1_798_344_816,
    };
    expect(asked).toEqual([
      {
        certificate: leaf,
        errorCode: 0,
        hostname: "127.0.0.1",
        isIssuedByKnownRoot: true,
        validatedCertificate: {
          ...leaf,
          issuerCert: expect.objectContaining({
            serialNumber: "7438C0",
            subject: {
              commonName: "Test Root",
              country: "US",
              locality: "Bend",
              organizations: ["Test Org"],
              organizationUnits: ["Unit A", "Unit B"],
              state: "Oregon",
            },
          }),
        },
        verificationResult: "net::OK",
      },
    ]);
  });

  it("names what is wrong with the certificate", () => {
    const { asked, checks } = answering(0);

    decided(checks);

    expect(asked).toEqual([
      expect.objectContaining({
        errorCode: -202,
        isIssuedByKnownRoot: false,
        verificationResult: "net::ERR_CERT_AUTHORITY_INVALID",
      }),
    ]);
  });

  it("asks once of each certificate and host, even after the app's check changes", () => {
    const { asked, checks } = answering(0);

    decided(checks);
    decided(checks);
    decided(checks, peer({ hostname: "localhost" }));
    decided(checks, peer({ chain: [nodeCertificate("other")] }));
    checks.set((_, callback) => {
      callback(-2);
    });

    expect(asked.length).toBe(3);
    expect(decided(checks)).toEqual([undefined]);
    checks.set(null);
    expect(decided(checks)).toEqual([undefined]);
    expect(decided(checks, peer({ hostname: "new" }))).toEqual([
      "net::ERR_CERT_AUTHORITY_INVALID",
    ]);
  });

  it("asks again half an hour later", () => {
    let time = 0;
    const { asked, checks } = answering(0, () => time);

    decided(checks);
    time = 30 * 60 * 1000;
    decided(checks);

    expect(asked.length).toBe(2);
  });

  it("keeps the last 256 answers", () => {
    const { asked, checks } = answering(0);

    for (let index = 0; index < 257; index++) {
      decided(checks, peer({ hostname: `host-${index}` }));
    }
    decided(checks, peer({ hostname: "host-1" }));
    expect(asked.length).toBe(257);
    decided(checks, peer({ hostname: "host-0" }));
    expect(asked.length).toBe(258);
  });

  it("waits on for an app that throws, and takes a late answer", () => {
    const checks = createCertificateChecks();
    checks.set(() => {
      throw new Error("boom");
    });
    expect(() => decided(checks)).toThrow("boom");

    const callbacks: ((verification: number) => void)[] = [];
    checks.set((_, callback) => {
      callbacks.push(callback);
    });
    const heard = decided(checks);
    expect(heard).toEqual([]);
    callbacks[0]?.(0);
    expect(heard).toEqual([undefined]);
  });

  it("refuses an answer Electron refuses, and takes a right one after it", () => {
    const checks = createCertificateChecks();
    const said: unknown[] = [];
    checks.set((_, callback) => {
      for (const verification of [[], ["0"], [true], [1.5], [0], [-2]]) {
        try {
          callback(...verification);
        } catch (error) {
          said.push(error instanceof Error && error.message);
        }
      }
    });

    expect(decided(checks)).toEqual([undefined]);
    expect(said).toEqual([
      "Insufficient number of arguments.",
      "Error processing argument at index 0, conversion failure from 0",
      "Error processing argument at index 0, conversion failure from true",
      "Error processing argument at index 0, conversion failure from 1.5",
      "One-time callback was called more than once",
    ]);
  });

  it("takes only a function or null", () => {
    const checks = createCertificateChecks();

    for (const wrong of ["x", 1, undefined, {}]) {
      expect(() => {
        checks.set(wrong as unknown as null);
      }).toThrow(new TypeError("Must pass null or function"));
    }
  });
});

describe("the engine's question about a certificate", () => {
  const certificate = {
    data: "PEM",
    fingerprint: "sha256/a",
    issuer: {
      commonName: "CA",
      country: "",
      locality: "",
      organizations: [],
      organizationUnits: [],
      state: "",
    },
    issuerName: "CA",
    serialNumber: "01",
    subject: {
      commonName: "leaf",
      country: "",
      locality: "",
      organizations: [],
      organizationUnits: [],
      state: "",
    },
    subjectName: "leaf",
    validExpiry: 2,
    validStart: 1,
  };
  const root = { ...certificate, fingerprint: "sha256/b" };
  const incoming = {
    ask: 4,
    chain: [certificate],
    error: "net::ERR_CERT_AUTHORITY_INVALID",
    error_code: -202,
    hostname: "a.test",
    known_root: false,
    session: "",
    type: "certificate_check",
    validated_chain: [certificate, root],
  } as const;

  it("is the app's check's to answer, once for each certificate and host", () => {
    const { asked, checks } = answering(0);
    const sent: unknown[] = [];
    const answer = (ask: number) => {
      answerCertificateCheck(
        checks,
        {
          ...incoming,
          ask,
          chain: [...incoming.chain],
          validated_chain: [...incoming.validated_chain],
        },
        (message) => {
          sent.push(message);
        },
      );
    };

    answer(4);
    answer(5);

    expect(asked).toEqual([
      {
        certificate,
        errorCode: -202,
        hostname: "a.test",
        isIssuedByKnownRoot: false,
        validatedCertificate: { ...certificate, issuerCert: root },
        verificationResult: "net::ERR_CERT_AUTHORITY_INVALID",
      },
    ]);
    expect(sent).toEqual([
      { ask: 4, result: 0, type: "certificate_check_answer" },
      { ask: 5, result: 0, type: "certificate_check_answer" },
    ]);
  });

  it("is left to the engine when the app says so, or no longer checks", () => {
    const sent: unknown[] = [];
    const deferring = answering(-3).checks;
    const none = createCertificateChecks();

    for (const checks of [deferring, none]) {
      answerCertificateCheck(
        checks,
        {
          ...incoming,
          chain: [...incoming.chain],
          validated_chain: [...incoming.validated_chain],
        },
        ({ result }) => {
          sent.push(result);
        },
      );
    }

    expect(sent).toEqual([-3, -3]);
  });
});

it("names Node's errors of a certificate as Chromium does, and no others", () => {
  expect(
    ["ERR_TLS_CERT_ALTNAME_INVALID", "CERT_HAS_EXPIRED", "ECONNREFUSED"].map(
      nameOfNodeError,
    ),
  ).toEqual([
    "net::ERR_CERT_COMMON_NAME_INVALID",
    "net::ERR_CERT_DATE_INVALID",
    undefined,
  ]);
});
