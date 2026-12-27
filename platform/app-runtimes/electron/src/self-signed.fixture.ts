// A self-signed certificate for a test's own server, made as it runs.

import { generateKeyPairSync, sign } from "node:crypto";

/** A DER value of type `tag`. Those here are all under 64 KiB. */
const der = (tag: number, ...parts: readonly Uint8Array[]) => {
  const body = Buffer.concat(parts);
  const length =
    body.length < 128
      ? [body.length]
      : [0x82, body.length >> 8, body.length & 0xff];
  return Buffer.concat([Buffer.from([tag, ...length]), body]);
};

const sequence = (...parts: readonly Uint8Array[]) => der(0x30, ...parts);
const COMMON_NAME = Buffer.from("0603550403", "hex");
const ECDSA_WITH_SHA256 = sequence(Buffer.from("06082a8648ce3d040302", "hex"));

/** The key and the certificate, as PEM, of a server that calls itself `name`. */
export const selfSigned = (name: string) => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const called = sequence(
    der(0x31, sequence(COMMON_NAME, der(0x0c, Buffer.from(name)))),
  );
  const valid = sequence(
    der(0x17, Buffer.from("200101000000Z")),
    der(0x17, Buffer.from("491231235959Z")),
  );
  const body = sequence(
    der(0x02, Buffer.from([1])),
    ECDSA_WITH_SHA256,
    called,
    valid,
    called,
    publicKey.export({ format: "der", type: "spki" }),
  );
  const certificate = sequence(
    body,
    ECDSA_WITH_SHA256,
    der(0x03, Buffer.from([0]), sign("sha256", body, privateKey)),
  );
  return {
    cert: `-----BEGIN CERTIFICATE-----\n${certificate.toString("base64")}\n-----END CERTIFICATE-----\n`,
    key: privateKey.export({ format: "pem", type: "pkcs8" }),
  };
};
