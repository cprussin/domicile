// Finds which project published a package, from the record npm keeps of where
// each version was built. The project's build signs that record. It says where
// a package came from, not whether it does what it should.

import type { Bundle } from "@sigstore/bundle";
import { bundleFromJSON, ValidationError } from "@sigstore/bundle";
import { TrustedRoot } from "@sigstore/protobuf-specs";
import type { SignedEntity } from "@sigstore/verify";
import {
  toSignedEntity,
  toTrustMaterial,
  VerificationError,
  Verifier,
} from "@sigstore/verify";
import { z } from "zod";

import trustedRoot from "./trusted-root.json";

/** The project a package was built from. */
export const projectSchema = z.object({
  /** What the project's host calls it for good, whatever its name. */
  id: z.string(),
  /** Who says the build was the project's. */
  issuer: z.string(),
  /** What the project's host calls its owner for good. */
  owner: z.string(),
  /** Its address, as `https://github.com/owner/project`. */
  repository: z.string().regex(/^https:\/\/[\w./-]+$/),
});

export type Project = z.infer<typeof projectSchema>;

/** Who published a package, with no project if nobody can tell. */
export const publisherSchema = z.object({
  project: projectSchema.optional(),
});

export type Publisher = z.infer<typeof publisherSchema>;

export const UNKNOWN: Publisher = { project: undefined };

/** A package's version, with the hash of its files in hex. */
export type Release = {
  readonly name: string;
  readonly sha512: string | undefined;
  readonly version: string;
};

/**
 * Who published `release`, given npm's `attestations` of it, if it has any.
 * Throws when they are for something else, or weren't signed by who they say.
 */
export const publisherOf = (
  release: Release,
  attestations: unknown,
): Publisher => {
  const record = recordIn(attestations);
  if (record === undefined || !isSignedByKnown(record, release)) {
    return UNKNOWN;
  } else {
    checkIsFor(release, record.statement);
    return { project: projectIn(record.certificate) };
  }
};

type Certificate = Extract<
  SignedEntity["key"],
  { readonly $case: "certificate" }
>["certificate"];

/** npm's record of where a package was built. */
type BuildRecord = {
  /** Names the project whose build signed it. */
  readonly certificate: Certificate;
  readonly entity: SignedEntity;
  /** What was signed, as JSON. */
  readonly statement: string;
};

/** Who may say that a build was a project's. */
const ISSUERS = [
  "https://token.actions.githubusercontent.com",
  "https://gitlab.com",
];

/** Which record is where a package was built. npm keeps others beside it. */
const PROVENANCE = "https://slsa.dev/provenance/";

/** Where a certificate says each thing about the project that signed. */
enum Extension {
  Issuer = "1.3.6.1.4.1.57264.1.8",
  Repository = "1.3.6.1.4.1.57264.1.12",
  RepositoryId = "1.3.6.1.4.1.57264.1.15",
  OwnerId = "1.3.6.1.4.1.57264.1.17",
}

const TRUSTED = toTrustMaterial(TrustedRoot.fromJSON(trustedRoot));

const attestationsSchema = z.object({
  attestations: z.array(
    z.object({ bundle: z.unknown(), predicateType: z.string() }),
  ),
});

const statementSchema = z.object({
  predicateType: z.string().startsWith(PROVENANCE),
  subject: z.array(
    z.object({
      digest: z.object({ sha512: z.string() }),
      name: z.string(),
    }),
  ),
});

/** The record in npm's answer, or `undefined` for none this can read. */
const recordIn = (attestations: unknown): BuildRecord | undefined => {
  const found =
    attestations === undefined
      ? undefined
      : attestationsSchema
          .parse(attestations)
          .attestations.find(({ predicateType }) =>
            predicateType.startsWith(PROVENANCE),
          );
  const bundle = found === undefined ? undefined : bundleIn(found.bundle);
  if (bundle?.content.$case === "dsseEnvelope") {
    const entity = toSignedEntity(bundle);
    return entity.key.$case === "certificate"
      ? {
          certificate: entity.key.certificate,
          entity,
          statement: bundle.content.dsseEnvelope.payload.toString(),
        }
      : undefined;
  } else {
    return undefined;
  }
};

/** `json` as a signed record, or `undefined` in a form newer than this. */
const bundleIn = (json: unknown): Bundle | undefined => {
  try {
    return bundleFromJSON(json);
  } catch (error) {
    if (error instanceof ValidationError) {
      return undefined;
    } else {
      throw error;
    }
  }
};

/**
 * Whether the project that `record` names signed it, or `false` when who
 * vouches for that is newer than this Domicile. Throws if it didn't.
 */
const isSignedByKnown = (
  { certificate, entity }: BuildRecord,
  release: Release,
): boolean => {
  if (isVouchedByKnown(certificate, entity)) {
    try {
      new Verifier(TRUSTED).verify(entity);
      return true;
    } catch (error) {
      if (
        error instanceof VerificationError &&
        error.code === "TIMESTAMP_ERROR"
      ) {
        // It may be timed by a clock this Domicile doesn't know.
        return false;
      } else {
        throw refused(release, "its publisher's signature is wrong", error);
      }
    }
  } else {
    return false;
  }
};

/**
 * Whether this Domicile knows the keys of all who vouch for the signature.
 * They change about once a year, which must not read as a forgery.
 */
const isVouchedByKnown = (
  certificate: Certificate,
  { tlogEntries }: SignedEntity,
): boolean => {
  const authority = certificate.extAuthorityKeyID?.keyIdentifier;
  const listings = certificate.extSCT?.signedCertificateTimestamps ?? [];
  return (
    TRUSTED.certificateAuthorities
      .flatMap(({ certChain }) => certChain)
      .some(
        ({ extSubjectKeyID }) =>
          authority !== undefined &&
          extSubjectKeyID?.keyIdentifier.equals(authority) === true,
      ) &&
    tlogEntries.every(({ logId }) =>
      TRUSTED.tlogs.some(({ logID }) => logID.equals(logId.keyId)),
    ) &&
    listings.every((listing) =>
      TRUSTED.ctlogs.some(({ logID }) => logID.equals(listing.logID)),
    )
  );
};

/** Throws unless the signed `statement` is about `release`. */
const checkIsFor = (release: Release, statement: string): void => {
  const { subject } = statementSchema.parse(JSON.parse(statement));
  // As a package URL, where a scope's `@` is escaped.
  const named = `pkg:npm/${release.name.replace("@", "%40")}@${release.version}`;
  if (
    !subject.some(
      ({ digest, name }) => name === named && digest.sha512 === release.sha512,
    )
  ) {
    throw refused(release, "it isn't what its publisher signed");
  }
};

/** The project a verified `certificate` names, if a host known here says so. */
const projectIn = (certificate: Certificate): Project | undefined => {
  const issuer = textIn(certificate, Extension.Issuer);
  return issuer !== undefined && ISSUERS.includes(issuer)
    ? projectSchema.parse({
        id: textIn(certificate, Extension.RepositoryId),
        issuer,
        owner: textIn(certificate, Extension.OwnerId),
        repository: textIn(certificate, Extension.Repository),
      })
    : undefined;
};

const textIn = (
  certificate: Certificate,
  extension: Extension,
): string | undefined =>
  certificate.extension(extension)?.valueObj.subs[0]?.value.toString();

const refused = (
  { name, version }: Release,
  why: string,
  cause?: unknown,
): Error =>
  new Error(
    `domicile-builder: ${name} ${version} was not installed: ${why}. Someone may have changed it.`,
    { cause },
  );
