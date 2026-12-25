// What the gallery reads from npm. A package that isn't there, or says nothing
// about where it was built, is an answer; npm failing is an error, so the site
// keeps the index it has.

import { z } from "zod";

const REGISTRY = "https://registry.npmjs.org";
const PROVENANCE = "https://slsa.dev/provenance/v1";
const BUILDER = "https://github.com/actions/runner/github-hosted";
const MAX_TARBALL_BYTES = 32 * 1024 * 1024;

/** A package's versions on npm. */
export type Published = {
  latest: string;
  versions: {
    /** Its maker's reason for withdrawing it. */
    deprecated: string | undefined;
    integrity: string;
    published: string;
    tarball: string;
    version: string;
  }[];
};

/** What a version was built from, as npm checked when it was published. */
export type Provenance = {
  commit: string;
  repository: string;
  /** The tarball that was built, in hex. */
  sha512: string;
};

export type Registry = {
  provenance: (
    name: string,
    version: string,
  ) => Promise<Provenance | undefined>;
  published: (name: string) => Promise<Published | undefined>;
  /** A tarball's bytes; undefined when it is too big to read. */
  tarball: (url: string) => Promise<Uint8Array | undefined>;
};

export const npm = (fetcher: typeof fetch = fetch): Registry => ({
  provenance: async (name, version) => {
    const response = await ask(
      `${REGISTRY}/-/npm/v1/attestations/${name}@${version}`,
      fetcher,
    );
    return response === undefined
      ? undefined
      : readProvenance(
          await response.json(),
          // A package URL escapes the `@` a scope starts with.
          `pkg:npm/${name.replace(/^@/, "%40")}@${version}`,
        );
  },
  published: async (name) => {
    const response = await ask(
      `${REGISTRY}/${name.replace("/", "%2F")}`,
      fetcher,
    );
    return response === undefined
      ? undefined
      : readPublished(await response.json());
  },
  tarball: async (url) => {
    if (url.startsWith(`${REGISTRY}/`)) {
      const response = await ask(url, fetcher);
      if (response === undefined) {
        throw new Error(`npm has no ${url}`);
      } else {
        return Number(response.headers.get("content-length")) >
          MAX_TARBALL_BYTES
          ? undefined
          : new Uint8Array(await response.arrayBuffer());
      }
    } else {
      throw new Error(`${url} isn't on npm's registry`);
    }
  },
});

const ask = async (
  url: string,
  fetcher: typeof fetch,
): Promise<Response | undefined> => {
  const response = await fetcher(url);
  if (response.ok) {
    return response;
  } else if (response.status === 404) {
    return undefined;
  } else {
    throw new Error(`npm answered ${String(response.status)} for ${url}`);
  }
};

const packageSchema = z.object({
  "dist-tags": z.object({ latest: z.string() }),
  time: z.record(z.string(), z.string()),
  versions: z.record(
    z.string(),
    z.object({
      deprecated: z.string().optional(),
      dist: z.object({ integrity: z.string(), tarball: z.string() }),
    }),
  ),
});

/** What npm keeps of a package its maker took off it: no versions. */
const takenOffSchema = z.object({
  time: z.object({ unpublished: z.object({}) }),
});

const readPublished = (body: unknown): Published | undefined => {
  if (takenOffSchema.safeParse(body).success) {
    return undefined;
  } else {
    const { "dist-tags": tags, time, versions } = packageSchema.parse(body);
    return {
      latest: tags.latest,
      versions: Object.entries(versions).map(
        ([version, { deprecated, dist }]) => ({
          deprecated: deprecated === "" ? undefined : deprecated,
          integrity: dist.integrity,
          published: z.iso.datetime().parse(time[version]),
          tarball: dist.tarball,
          version,
        }),
      ),
    };
  }
};

const attestationsSchema = z.object({
  attestations: z.array(
    z.object({
      bundle: z.object({ dsseEnvelope: z.object({ payload: z.string() }) }),
      predicateType: z.string(),
    }),
  ),
});

const statementSchema = z.object({
  predicate: z.object({
    buildDefinition: z.object({
      externalParameters: z.object({
        workflow: z.object({ repository: z.string() }),
      }),
      resolvedDependencies: z.tuple(
        [z.object({ digest: z.object({ gitCommit: z.string() }) })],
        z.unknown(),
      ),
    }),
    runDetails: z.object({ builder: z.object({ id: z.literal(BUILDER) }) }),
  }),
  predicateType: z.literal(PROVENANCE),
  subject: z.tuple([
    z.object({ digest: z.object({ sha512: z.string() }), name: z.string() }),
  ]),
});

const readProvenance = (
  body: unknown,
  subject: string,
): Provenance | undefined => {
  const payload = attestationsSchema
    .parse(body)
    .attestations.find(({ predicateType }) => predicateType === PROVENANCE)
    ?.bundle.dsseEnvelope.payload;
  const statement =
    payload === undefined
      ? undefined
      : statementSchema.safeParse(
          JSON.parse(Buffer.from(payload, "base64").toString()),
        ).data;
  const [built] = statement?.subject ?? [];
  return statement === undefined || built?.name !== subject
    ? undefined
    : {
        commit:
          statement.predicate.buildDefinition.resolvedDependencies[0].digest
            .gitCommit,
        repository:
          statement.predicate.buildDefinition.externalParameters.workflow
            .repository,
        sha512: built.digest.sha512,
      };
};
