import { describe, expect, it } from "bun:test";

import attestations from "../fixtures/vite-8.0.0-attestations.json";
import { publisherOf } from "./publisher";

const [{ bundle }] = attestations.attestations as [
  (typeof attestations.attestations)[number],
];

const VITE = {
  name: "vite",
  // shell-publisher.test.ts checks this against the hash in a lockfile.
  sha512: JSON.parse(
    Buffer.from(bundle.dsseEnvelope.payload, "base64").toString(),
  ).subject[0].digest.sha512,
  version: "8.0.0",
};

/** What npm would answer had its text `from` been `to`. */
const altered = (from: string, to: string): unknown => {
  const text = JSON.stringify(attestations);
  expect(text).toContain(from);
  return JSON.parse(text.replaceAll(from, to));
};

/** `base64` with its byte `at` changed. */
const flipped = (base64: string, at: number): string => {
  const bytes = Buffer.from(base64, "base64");
  bytes[at] = (bytes[at] ?? 0) ^ 1;
  return bytes.toString("base64");
};

describe("the publisher of a package", () => {
  it("is the project npm's signed record names", () => {
    expect(publisherOf(VITE, attestations)).toEqual({
      project: {
        id: "257485422",
        issuer: "https://token.actions.githubusercontent.com",
        owner: "65625612",
        repository: "https://github.com/vitejs/vite",
      },
    });
  });

  it("is unknown when npm has no record of it", () => {
    expect(publisherOf(VITE, undefined)).toEqual({ project: undefined });
    expect(publisherOf(VITE, { attestations: [] })).toEqual({
      project: undefined,
    });
  });

  it("is unknown when only npm signed for it", () => {
    expect(
      publisherOf(
        VITE,
        altered(
          "https://slsa.dev/provenance/v1",
          "https://github.com/npm/attestation/tree/main/specs/publish/v0.1",
        ),
      ),
    ).toEqual({ project: undefined });
  });

  it("is refused when the record is for other files", () => {
    expect(() =>
      publisherOf({ ...VITE, sha512: "0".repeat(128) }, attestations),
    ).toThrow(
      "vite 8.0.0 was not installed: it isn't what its publisher signed",
    );
  });

  it("is refused when the record is for another version or package", () => {
    expect(() =>
      publisherOf({ ...VITE, version: "8.0.1" }, attestations),
    ).toThrow("isn't what its publisher signed");
    expect(() =>
      publisherOf({ ...VITE, name: "@evil/vite" }, attestations),
    ).toThrow("isn't what its publisher signed");
  });

  it("is refused when the package's own fingerprint is missing", () => {
    expect(() =>
      publisherOf({ ...VITE, sha512: undefined }, attestations),
    ).toThrow("isn't what its publisher signed");
  });

  it("is refused when the record was changed after it was signed", () => {
    const { payload } = bundle.dsseEnvelope;
    const statement = Buffer.from(payload, "base64").toString();
    const forged = statement.replaceAll(VITE.sha512, "0".repeat(128));
    expect(() =>
      publisherOf(
        { ...VITE, sha512: "0".repeat(128) },
        altered(payload, Buffer.from(forged).toString("base64")),
      ),
    ).toThrow("signature is wrong");
  });

  it("is refused when the signature or its certificate was changed", () => {
    const [signature] = bundle.dsseEnvelope.signatures;
    const { rawBytes } = bundle.verificationMaterial.certificate;
    const sig = signature?.sig ?? "";
    expect(() => publisherOf(VITE, altered(sig, flipped(sig, 20)))).toThrow(
      "signature is wrong",
    );
    const name = Buffer.from(rawBytes, "base64").indexOf("vitejs/vite");
    expect(() =>
      publisherOf(VITE, altered(rawBytes, flipped(rawBytes, name))),
    ).toThrow("signature is wrong");
  });

  it("is unknown when this Domicile doesn't know who keeps the record", () => {
    const [entry] = bundle.verificationMaterial.tlogEntries;
    const log = entry?.logId.keyId ?? "";
    expect(publisherOf(VITE, altered(log, flipped(log, 3)))).toEqual({
      project: undefined,
    });
  });

  it("is unknown when the record is in a form this Domicile can't read", () => {
    expect(
      publisherOf(VITE, altered("sigstore.bundle.v0.3", "sigstore.bundle.v9")),
    ).toEqual({ project: undefined });
  });

  it("throws when npm answers something else", () => {
    expect(() => publisherOf(VITE, { error: "down" })).toThrow();
  });
});
