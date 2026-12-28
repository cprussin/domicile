import { describe, expect, it } from "bun:test";
import { createProxies } from "./proxy-servers.ts";

const URL_ = "http://a.test/";

/** The proxies of a session the engine resolves `resolved` for. */
const proxies = (resolved: string, dead: readonly string[] = []) => {
  const tried: string[] = [];
  const clock = { now: 0 };
  return {
    clock,
    ...createProxies({
      now: () => clock.now,
      reaches: ({ host }) => {
        tried.push(host);
        return Promise.resolve(!dead.includes(host));
      },
      resolve: () => Promise.resolve(resolved),
    }),
    tried,
  };
};

describe(createProxies, () => {
  it("reads each kind of proxy the engine resolves", async () => {
    const read = [];
    for (const resolved of [
      "DIRECT",
      "PROXY a.test:80",
      "HTTPS a.test:443",
      "SOCKS a.test:1080",
      "SOCKS5 [::1]:1080",
    ]) {
      read.push(await proxies(resolved).proxyFor(URL_));
    }

    expect(read).toEqual([
      undefined,
      { host: "a.test", kind: "http", port: 80 },
      { host: "a.test", kind: "https", port: 443 },
      { host: "a.test", kind: "socks4", port: 1080 },
      { host: "::1", kind: "socks5", port: 1080 },
    ]);
  });

  it("goes on past a proxy it can't reach, and leaves it for five minutes, as Chromium does", async () => {
    const { clock, proxyFor, tried } = proxies(
      "PROXY dead:1; PROXY good:2; DIRECT",
      ["dead"],
    );

    expect((await proxyFor(URL_))?.host).toBe("good");
    expect((await proxyFor(URL_))?.host).toBe("good");
    clock.now = 5 * 60 * 1000;
    expect((await proxyFor(URL_))?.host).toBe("good");

    expect(tried).toEqual(["dead", "good", "good", "dead", "good"]);
  });

  it("goes by the last without trying it, so that its own failure is the one said", async () => {
    const { proxyFor, tried } = proxies("PROXY dead:1", ["dead"]);
    const direct = proxies("PROXY dead:1;DIRECT", ["dead"]);

    expect((await proxyFor(URL_))?.host).toBe("dead");
    expect(tried).toEqual([]);
    expect(await direct.proxyFor(URL_)).toBeUndefined();
  });

  it("fails when there is none to go by, or one it doesn't know", async () => {
    await expect(proxies("").proxyFor(URL_)).rejects.toThrow(
      "net::ERR_NO_SUPPORTED_PROXIES",
    );
    await expect(proxies("QUIC a.test:443").proxyFor(URL_)).rejects.toThrow(
      "the engine resolved a proxy Domicile can't use: QUIC a.test:443",
    );
  });
});
