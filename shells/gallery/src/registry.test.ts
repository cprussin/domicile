import { describe, expect, test } from "bun:test";

import { npm } from "./registry";

/** A `fetch` that answers these addresses, and 404 to the rest. */
const answering = (answers: Record<string, unknown>) =>
  ((input: string) => {
    const answer = answers[input];
    return Promise.resolve(
      answer === undefined
        ? new Response("not found", { status: 404 })
        : new Response(JSON.stringify(answer)),
    );
  }) as unknown as typeof fetch;

const statement = (changes: object = {}) => ({
  predicate: {
    buildDefinition: {
      externalParameters: {
        workflow: { repository: "https://github.com/a/harbor" },
      },
      resolvedDependencies: [{ digest: { gitCommit: "abc" } }],
    },
    runDetails: {
      builder: { id: "https://github.com/actions/runner/github-hosted" },
    },
  },
  predicateType: "https://slsa.dev/provenance/v1",
  subject: [{ digest: { sha512: "beef" }, name: "pkg:npm/harbor@1.0.0" }],
  ...changes,
});

const attested = (...statements: object[]) => ({
  attestations: statements.map((one) => ({
    bundle: { dsseEnvelope: { payload: btoa(JSON.stringify(one)) } },
    predicateType: (one as { predicateType: string }).predicateType,
  })),
});

const ATTESTATIONS =
  "https://registry.npmjs.org/-/npm/v1/attestations/harbor@1.0.0";

const provenance = (...statements: object[]) =>
  npm(answering({ [ATTESTATIONS]: attested(...statements) })).provenance(
    "harbor",
    "1.0.0",
  );

describe("npm", () => {
  test("reads a package's versions", async () => {
    const registry = npm(
      answering({
        "https://registry.npmjs.org/@a%2Fharbor": {
          "dist-tags": { latest: "1.0.0" },
          time: { "1.0.0": "2026-12-01T00:00:00.000Z" },
          versions: {
            "1.0.0": {
              dist: {
                integrity: "sha512-aa",
                tarball:
                  "https://registry.npmjs.org/@a/harbor/-/harbor-1.0.0.tgz",
              },
            },
          },
        },
      }),
    );
    expect(await registry.published("@a/harbor")).toEqual({
      latest: "1.0.0",
      versions: [
        {
          deprecated: undefined,
          integrity: "sha512-aa",
          published: "2026-12-01T00:00:00.000Z",
          tarball: "https://registry.npmjs.org/@a/harbor/-/harbor-1.0.0.tgz",
          version: "1.0.0",
        },
      ],
    });
  });

  test("has nothing for a package that isn't there", async () => {
    const registry = npm(answering({}));
    expect(await registry.published("harbor")).toBeUndefined();
    expect(await registry.provenance("harbor", "1.0.0")).toBeUndefined();
  });

  // npm keeps a page without versions for one its maker took off.
  test("has nothing for a package taken off npm", async () => {
    const registry = npm(
      answering({
        "https://registry.npmjs.org/harbor": {
          _id: "harbor",
          name: "harbor",
          time: {
            "1.0.0": "2026-12-01T00:00:00.000Z",
            unpublished: {
              time: "2026-12-02T00:00:00.000Z",
              versions: ["1.0.0"],
            },
          },
        },
      }),
    );
    expect(await registry.published("harbor")).toBeUndefined();
  });

  test("fails when npm does", () => {
    const registry = npm((() =>
      Promise.resolve(
        new Response("", { status: 503 }),
      )) as unknown as typeof fetch);
    expect(registry.published("harbor")).rejects.toThrow("npm answered 503");
  });

  // npm keeps "" for a version whose withdrawal its maker took back.
  test("takes a version put back as not withdrawn", async () => {
    const registry = npm(
      answering({
        "https://registry.npmjs.org/harbor": {
          "dist-tags": { latest: "1.0.0" },
          time: { "1.0.0": "2026-12-01T00:00:00.000Z" },
          versions: {
            "1.0.0": {
              deprecated: "",
              dist: { integrity: "sha512-aa", tarball: "https://a.example" },
            },
          },
        },
      }),
    );
    expect(
      (await registry.published("harbor"))?.versions[0]?.deprecated,
    ).toBeUndefined();
  });

  test("has no tarball bigger than its limit", async () => {
    const registry = npm((() =>
      Promise.resolve(
        new Response("", { headers: { "content-length": "99999999" } }),
      )) as unknown as typeof fetch);
    expect(
      await registry.tarball("https://registry.npmjs.org/a/-/a-1.0.0.tgz"),
    ).toBeUndefined();
  });

  test("fails on a tarball from anywhere else", () => {
    expect(
      npm(answering({})).tarball("https://a.example/harbor.tgz"),
    ).rejects.toThrow("isn't on npm's registry");
  });

  test("reads what a version was built from", async () => {
    expect(
      await provenance(
        { predicateType: "https://github.com/npm/attestation" },
        statement(),
      ),
    ).toEqual({
      commit: "abc",
      repository: "https://github.com/a/harbor",
      sha512: "beef",
    });
  });

  // npm escapes the `@` of a scope there, as package URLs do.
  test("reads what a scoped version was built from", async () => {
    const registry = npm(
      answering({
        "https://registry.npmjs.org/-/npm/v1/attestations/@a/harbor@1.0.0":
          attested(
            statement({
              subject: [
                {
                  digest: { sha512: "beef" },
                  name: "pkg:npm/%40a/harbor@1.0.0",
                },
              ],
            }),
          ),
      }),
    );
    expect((await registry.provenance("@a/harbor", "1.0.0"))?.commit).toBe(
      "abc",
    );
  });

  test.each([
    [
      "for another package",
      statement({
        subject: [{ digest: { sha512: "beef" }, name: "pkg:npm/port@1.0.0" }],
      }),
    ],
    [
      "from a machine GitHub doesn't run",
      statement({
        predicate: {
          ...statement().predicate,
          runDetails: {
            builder: { id: "https://github.com/actions/runner/self-hosted" },
          },
        },
      }),
    ],
    ["in a form this can't read", statement({ predicate: {} })],
  ])("has no provenance when it is %s", async (_name, one) => {
    expect(await provenance(one)).toBeUndefined();
  });
});
