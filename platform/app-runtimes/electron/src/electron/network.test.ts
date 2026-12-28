import { describe, expect, it } from "bun:test";
import type { AppNetwork } from "./network.ts";
import { createSessionNetworks, proxyChallengeOf } from "./network.ts";

const refused = () => {
  throw new Error("not used here");
};

/** The app's network, whose requests fail with `cause`, or by its check. */
const failing = (cause: Error, resolved = "DIRECT") => {
  const ways: Parameters<AppNetwork["through"]>[0][] = [];
  const network: AppNetwork = {
    connect: refused,
    fetch: () => Promise.reject(new TypeError("fetch failed", { cause })),
    reaches: refused,
    through: (way) => {
      ways.push(way);
      return {
        connect: refused,
        fetch: () => Promise.resolve(new Response("asked")),
      };
    },
  };
  const checked: string[] = [];
  const narrowed: unknown[] = [];
  return {
    checked,
    narrowed,
    networks: createSessionNetworks(
      network,
      () => Promise.resolve(resolved),
      (partition) => checked.push(partition),
      (partition, config) => narrowed.push([partition, config]),
    ),
    ways,
  };
};

const selfSigned = Object.assign(new Error("self-signed certificate"), {
  code: "DEPTH_ZERO_SELF_SIGNED_CERT",
});

it("asks for the session whose app checks certificates, and no other", async () => {
  const { checked, networks, ways } = failing(selfSigned);

  networks("persist:b").setCertificateVerifyProc(null);
  networks("").setCertificateVerifyProc(() => undefined);
  networks("").setCertificateVerifyProc(null);
  networks("").setCertificateVerifyProc(() => undefined);

  // Once: the answers its check gave hold after another's is set.
  expect(checked).toEqual([""]);

  const response = await networks("").fetch("https://localhost/");
  expect(await response.text()).toBe("asked");
  expect(ways).toEqual([
    { ask: networks("").checks.ask, proxy: undefined, tls: undefined },
  ]);
  await expect(
    networks("persist:b").fetch("https://localhost/"),
  ).rejects.toThrow("net::ERR_CERT_AUTHORITY_INVALID");
});

it("narrows the TLS of one session's requests, and tells the engine", async () => {
  const { narrowed, networks, ways } = failing(selfSigned);

  networks("").setSSLConfig({
    disabledCipherSuites: [0xc0_2f, 0x13_01],
    maxVersion: "tls1.2",
  });
  await networks("").fetch("https://localhost/");
  networks("").setSSLConfig({ minVersion: "tls1.3" });
  await networks("").fetch("https://localhost/");

  expect(narrowed).toEqual([
    ["", { disabled_cipher_suites: [0xc0_2f, 0x13_01], max_version: "tls1_2" }],
    ["", { disabled_cipher_suites: [], min_version: "tls1_3" }],
  ]);
  // TLS 1.3's ciphers have no name here: none can be turned off.
  expect(ways.map(({ tls }) => tls)).toEqual([
    { ciphers: ":!ECDHE-RSA-AES128-GCM-SHA256", maxVersion: "TLSv1.2" },
    { ciphers: "", minVersion: "TLSv1.3" },
  ]);
  await expect(
    networks("persist:b").fetch("https://localhost/"),
  ).rejects.toThrow("net::ERR_CERT_AUTHORITY_INVALID");
});

it("fails as Electron does on a certificate the app refused", async () => {
  const { networks } = failing(new Error("net::ERR_FAILED"));

  await expect(networks("").fetch("https://localhost/")).rejects.toThrow(
    /^net::ERR_FAILED$/,
  );
});

it("passes on a failure that isn't a certificate's", async () => {
  const { networks } = failing(
    Object.assign(new Error("refused"), { code: "ECONNREFUSED" }),
  );

  await expect(networks("").fetch("https://localhost/")).rejects.toThrow(
    "fetch failed",
  );
});

describe("a session with a proxy", () => {
  /** A network whose requests past a proxy have `outcome`. */
  const proxied = (outcome: () => Promise<Response>) => {
    const proxies: unknown[] = [];
    const asked: string[] = [];
    const network: AppNetwork = {
      connect: refused,
      fetch: () => Promise.resolve(new Response("direct")),
      reaches: refused,
      through: ({ proxy }) => {
        proxies.push(proxy);
        return { connect: refused, fetch: outcome };
      },
    };
    const networks = createSessionNetworks(
      network,
      (partition, url) => {
        asked.push(`${partition} ${url}`);
        return Promise.resolve(
          partition === "a" ? "PROXY proxy.test:8080" : "DIRECT",
        );
      },
      refused,
      () => undefined,
    );
    return { asked, networks, proxies };
  };

  it("sends each request the way the engine resolves for its URL, over connections it keeps", async () => {
    const { asked, networks, proxies } = proxied(() =>
      Promise.resolve(new Response("proxied")),
    );

    const texts = [];
    for (const partition of ["a", "a", "b"]) {
      const response = await networks(partition).fetch("http://a.test/x");
      texts.push(await response.text());
    }

    expect(texts).toEqual(["proxied", "proxied", "direct"]);
    expect(asked).toEqual([
      "a http://a.test/x",
      "a http://a.test/x",
      "b http://a.test/x",
    ]);
    expect(proxies).toEqual([{ host: "proxy.test", kind: "http", port: 8080 }]);
  });

  it("asks nothing for what reaches no server", async () => {
    const { asked, networks } = proxied(refused);

    await networks("a").fetch("data:,hi");

    expect(asked).toEqual([]);
  });

  it("gives what a proxy asks for, by its answer or its failure, and signs in to it from then on", async () => {
    const { networks, proxies } = proxied(() =>
      Promise.resolve(
        new Response("who?", {
          headers: { "proxy-authenticate": 'Basic realm="office"' },
          status: 407,
        }),
      ),
    );
    const tunnel = proxied(() =>
      Promise.reject(
        new TypeError("fetch failed", {
          cause: Object.assign(new Error("net::ERR_TUNNEL_CONNECTION_FAILED"), {
            challenge: 'Basic realm="office"',
          }),
        }),
      ),
    );

    const response = await networks("a").fetch("http://a.test/");
    const failure = await tunnel
      .networks("a")
      .fetch("https://a.test/")
      .catch((error: Error) => error);

    const challenge = {
      challenge: 'Basic realm="office"',
      proxy: { host: "proxy.test", kind: "http", port: 8080 } as const,
    };
    expect(proxyChallengeOf(response)).toMatchObject(challenge);
    expect(failure).toHaveProperty(
      "message",
      "net::ERR_TUNNEL_CONNECTION_FAILED",
    );
    expect(proxyChallengeOf(failure as Error)).toMatchObject(challenge);

    proxyChallengeOf(response)?.signIn("Basic bWU6cHc=");
    await networks("a").fetch("http://a.test/");
    expect(proxies.at(-1)).toEqual({
      authorization: "Basic bWU6cHc=",
      host: "proxy.test",
      kind: "http",
      port: 8080,
    });
  });
});
