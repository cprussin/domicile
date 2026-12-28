import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

it("serves the app Node's own child_process, with a fork that starts its child as Node, to require and import alike", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-child-process-"));
  const script = join(folder, "app.mjs");
  // Stands in for Node, which the engine's program run as Node would take
  // ELECTRON_RUN_AS_NODE out of its own environment as it starts.
  const node = join(folder, "node.sh");
  await writeFile(
    node,
    `#!/bin/sh\neval "last=\\\${$#}"\nprintf '%s|%s|%s' "$ELECTRON_RUN_AS_NODE" "$KEPT" "\${last##*/}"\n`,
    { mode: 0o755 },
  );
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    serveModules({}, {});
    const { createRequire } = await import("node:module");
    const { promisify } = await import("node:util");
    const node = process.getBuiltinModule("node:child_process");
    const required = createRequire(import.meta.url)("child_process");
    const imported = await import("node:child_process");
    const printed = (child) => new Promise((resolve) => {
      let text = "";
      child.stdout.on("data", (chunk) => { text += chunk; });
      child.once("close", () => resolve(text));
    });
    const options = { env: { KEPT: "yes" }, execPath: ${JSON.stringify(node)}, silent: true };
    console.log(JSON.stringify({
      forked: await printed(required.fork("child.mjs", ["a"], options)),
      forkedWithOptionsOnly: await printed(imported.fork("child.mjs", options)),
      forkedWithNoArguments: await printed(imported.fork("child.mjs", undefined, options)),
      wrongType: (() => { try { required.fork("child.mjs", "bad"); return "forked"; } catch (error) { return error.code; } })(),
      nodes: [
        required.spawn === node.spawn,
        required.exec === node.exec,
        imported.execFile === node.execFile,
        imported.fork === required.fork,
        imported.default === required,
        required === createRequire(import.meta.url)("node:child_process"),
      ],
      // As an app's modules each do: the custom one, each time.
      promisified: [
        promisify(required.exec) === promisify(imported.exec),
        promisify(imported.execFile) === node.execFile[promisify.custom],
      ],
    }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    forked: "1|yes|a",
    forkedWithNoArguments: "1|yes|child.mjs",
    forkedWithOptionsOnly: "1|yes|child.mjs",
    nodes: [true, true, true, true, true, true],
    promisified: [true, true],
    wrongType: "ERR_INVALID_ARG_TYPE",
  });
});

it("gives the app Electron's own v8_util and features bindings, which @electron/remote starts with, to require and import alike", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-linked-binding-"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    serveModules({ electron: { app: "app" } }, {});
    const { createRequire } = await import("node:module");
    createRequire(import.meta.url)("electron");
    const v8Util = process._linkedBinding("electron_common_v8_util");
    const plain = {};
    v8Util.setHiddenValue(plain, "simple", true);
    await import("electron");
    const again = process._linkedBinding("electron_common_v8_util");
    const kept = again.getHiddenValue(plain, "simple");
    again.deleteHiddenValue(plain, "simple");
    console.log(JSON.stringify({
      capturer: process._linkedBinding("electron_common_features").isDesktopCapturerEnabled(),
      deleted: again.getHiddenValue(plain, "simple") === undefined,
      globals: ["features", "hidden", "v8Util"].map((name) => (0, eval)("typeof " + name)),
      keys: Reflect.ownKeys(plain),
      kept,
      unknown: (() => { try { process._linkedBinding("electron_browser_app"); } catch (error) { return error.message; } })(),
      unset: v8Util.getHiddenValue({}, "simple") === undefined,
    }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    capturer: true,
    deleted: true,
    globals: ["undefined", "undefined", "undefined"],
    kept: true,
    keys: [],
    unknown: "No such binding was linked: electron_browser_app",
    unset: true,
  });
});

it("gives the host the app's network, which asks about each server's certificate before it sends anything", async () => {
  const folder = await mkdtemp(join(tmpdir(), "app-network-"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { appNetwork } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    const { selfSigned } = await import(${JSON.stringify(join(import.meta.dirname, "self-signed.fixture.ts"))});
    const { createHash } = await import("node:crypto");
    const http = await import("node:http");
    const https = await import("node:https");
    const net = await import("node:net");
    const heard = [];
    const answer = (request, response) => {
      heard.push(request.method + " " + request.url);
      response.end("hello");
    };
    const secured = https.createServer(selfSigned("here"), answer);
    secured.on("upgrade", (request, socket) => {
      heard.push("upgrade " + request.url + " " + request.headers["x-app"]);
      const accept = createHash("sha1")
        .update(request.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
        .digest("base64");
      socket.end(["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Accept: " + accept, "", ""].join("\\r\\n"));
    });
    const plain = http.createServer(answer);
    const at = async (server, scheme, host) => {
      if (!server.listening) await new Promise((listening) => server.listen(0, "127.0.0.1", listening));
      return new URL("/a", scheme + "//" + host + ":" + server.address().port).href;
    };
    /** What a request to "url" gave, or why it failed. */
    const fetched = async (network, url, init) => {
      try {
        return await (await network.fetch(url, init)).text();
      } catch (error) {
        return error.cause.code ?? error.cause.message;
      }
    };
    /** The first a socket to "url" says. */
    const socketSays = (network, url) => new Promise((says) => {
      const socket = network.connect(url, { headers: { "x-app": "notes" }, protocols: undefined });
      for (const type of ["open", "error"]) socket.addEventListener(type, () => says(type));
    });
    const asked = [];
    const checking = (decided) => appNetwork().through({ ask: (peer, decide) => {
      asked.push([peer.chain.map(({ subject }) => subject.CN), peer.error, peer.hostname, peer.isKnownRoot]);
      decide(decided);
    } });
    const taking = checking(undefined);
    const refusing = checking("net::ERR_FAILED");
    const secure = await at(secured, "https:", "127.0.0.1");
    const taken = [
      await fetched(taking, secure, { body: "me", method: "POST" }),
      await socketSays(taking, await at(secured, "wss:", "localhost")),
    ];
    const askedOfTaken = asked.splice(0);
    const heardOfTaken = heard.splice(0);
    const refused = [
      await fetched(refusing, secure),
      await socketSays(refusing, await at(secured, "wss:", "127.0.0.1")),
    ];
    const heardOfRefused = heard.splice(0);
    asked.length = 0;
    const plainUrl = await at(plain, "http:", "127.0.0.1");
    const unasked = [await fetched(refusing, plainUrl)];
    plain.close();
    plain.closeAllConnections();
    unasked.push(await fetched(refusing, plainUrl.replace("http:", "https:")), asked.length);
    // The server hangs up while the app still thinks.
    secured.once("secureConnection", () => secured.closeAllConnections());
    const late = appNetwork().through({ ask: (peer, decide) => {
      setTimeout(() => decide(undefined), 200);
    } });
    const hungUp = await fetched(late, secure);
    // An app's check that throws: its own error, and no answer.
    const thrown = [];
    process.on("uncaughtException", ({ message }) => thrown.push(message));
    const throwing = appNetwork().through({ ask: () => { throw new Error("the app's"); } });
    thrown.unshift(await Promise.race([
      fetched(throwing, secure),
      new Promise((waits) => setTimeout(() => waits("waits"), 200)),
    ]));
    // Only the TLS the app leaves: a version, then a cipher less, then another version.
    const talking = async (tls) => {
      const spoken = new Promise((speaks) => secured.once("secureConnection", (socket) => speaks(socket.getProtocol() + " " + socket.getCipher().name)));
      const said = await fetched(appNetwork().through({ ask: (peer, decide) => decide(undefined), tls }), secure);
      return said === "hello" ? await spoken : "failed";
    };
    const narrowed = [
      await talking({ ciphers: "", maxVersion: "TLSv1.2" }),
      await talking({ ciphers: ":!ECDHE-ECDSA-AES128-GCM-SHA256", maxVersion: "TLSv1.2" }),
      await talking({ ciphers: "", minVersion: "TLSv1.3" }),
    ];
    // A server that never starts TLS: Node's ten seconds, made short.
    const wait = globalThis.setTimeout;
    globalThis.setTimeout = (run, ms, ...given) => wait(run, ms === 10_000 ? 50 : ms, ...given);
    const silent = await fetched(taking, await at(net.createServer(() => {}), "https:", "127.0.0.1"));
    console.log(JSON.stringify({ askedOfTaken, heardOfRefused, heardOfTaken, hungUp, narrowed, refused, silent, taken, thrown, unasked }));
    process.exit();`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    askedOfTaken: [
      [["here"], "DEPTH_ZERO_SELF_SIGNED_CERT", "127.0.0.1", false],
      [["here"], "DEPTH_ZERO_SELF_SIGNED_CERT", "localhost", false],
    ],
    heardOfRefused: [],
    heardOfTaken: ["POST /a", "upgrade /a notes"],
    hungUp: "net::ERR_CONNECTION_CLOSED",
    narrowed: [
      "TLSv1.2 ECDHE-ECDSA-AES128-GCM-SHA256",
      "TLSv1.2 ECDHE-ECDSA-AES256-GCM-SHA384",
      "TLSv1.3 TLS_AES_256_GCM_SHA384",
    ],
    refused: ["net::ERR_FAILED", "error"],
    silent: "UND_ERR_CONNECT_TIMEOUT",
    taken: ["hello", "open"],
    thrown: ["waits", "the app's"],
    unasked: ["hello", "ECONNREFUSED", 0],
  });
});

it("sends the app's requests through each kind of proxy, as Electron does", async () => {
  const folder = await mkdtemp(join(tmpdir(), "app-proxy-"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { appNetwork } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    const { selfSigned } = await import(${JSON.stringify(join(import.meta.dirname, "self-signed.fixture.ts"))});
    const { createHash } = await import("node:crypto");
    const http = await import("node:http");
    const https = await import("node:https");
    const net = await import("node:net");
    const heard = [];
    const answer = (request, response) => {
      heard.push("site: " + request.method + " " + request.url + " for " + request.headers.host);
      response.end("hello");
    };
    const upgrade = (request, socket) => {
      const accept = createHash("sha1")
        .update(request.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
        .digest("base64");
      socket.write(["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Accept: " + accept, "", ""].join("\\r\\n"));
    };
    const listening = (server) => new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)));
    const secured = https.createServer(selfSigned("site"), answer).on("upgrade", upgrade);
    const plain = http.createServer(answer).on("upgrade", upgrade);
    const ports = { http: await listening(plain), https: await listening(secured) };
    /** Connects on to the site a proxy is asked for: no name here is real. */
    const onward = (port, socket, reply) => {
      const site = net.connect(port === 443 ? ports.https : ports.http, "127.0.0.1", () => {
        socket.write(reply);
        socket.pipe(site).pipe(socket);
      });
    };
    const signedIn = (request) => request.headers["proxy-authorization"] === "Basic bWU6cHc=";
    const proxying = (server, asks) => server
      .on("request", (request, response) => {
        heard.push("proxy: " + request.method + " " + request.url + " for " + request.headers.host);
        if (asks && !signedIn(request)) {
          response.writeHead(407, { "proxy-authenticate": "Basic realm=office" });
          response.end("who?");
        } else {
          const { pathname } = new URL(request.url);
          http.get({ headers: { host: request.headers.host }, host: "127.0.0.1", path: pathname, port: ports.http }, (from) => from.pipe(response));
        }
      })
      .on("connect", (request, socket) => {
        heard.push("proxy: CONNECT " + request.url + " for " + request.headers.host);
        socket.on("error", () => {});
        if (asks && !signedIn(request)) {
          socket.end("HTTP/1.1 407 Who\\r\\nProxy-Authenticate: Basic realm=office\\r\\n\\r\\n");
        } else if (request.url.startsWith("no.test")) {
          socket.end("HTTP/1.1 403 No\\r\\n\\r\\n");
        } else {
          onward(Number(request.url.split(":")[1]), socket, "HTTP/1.1 200 OK\\r\\n\\r\\n");
        }
      });
    const socks = net.createServer((socket) => {
      socket.on("error", () => {});
      let greeted = false;
      const hear = (data) => {
        if (data[0] === 5 && !greeted) {
          greeted = true;
          socket.write(Uint8Array.of(5, 0));
        } else if (data[0] === 5) {
          const name = data.subarray(5, 5 + data[4]).toString();
          heard.push("socks5: " + name);
          socket.off("data", hear);
          if (name === "no.test") socket.end(Uint8Array.of(5, 2, 0, 1, 0, 0, 0, 0, 0, 0));
          else onward(data.readUInt16BE(5 + data[4]), socket, Uint8Array.of(5, 0, 0, 1, 0, 0, 0, 0, 0, 0));
        } else {
          heard.push("socks4: " + data.subarray(4, 8).join("."));
          socket.off("data", hear);
          onward(data.readUInt16BE(2), socket, Uint8Array.of(0, 90, 0, 0, 0, 0, 0, 0));
        }
      };
      socket.on("data", hear);
    });
    const at = async (kind, server) => ({ host: "127.0.0.1", kind, port: await listening(server) });
    const proxies = {
      asking: await at("http", proxying(http.createServer(), true)),
      http: await at("http", proxying(http.createServer())),
      https: await at("https", proxying(https.createServer(selfSigned("proxy")))),
      socks5: await at("socks5", socks),
    };
    proxies.socks4 = { ...proxies.socks5, kind: "socks4" };
    proxies.signedIn = { ...proxies.asking, authorization: "Basic bWU6cHc=" };
    const closed = net.createServer();
    proxies.dead = await at("http", closed);
    closed.close();
    const asked = [];
    const network = appNetwork();
    const fetched = async (kind, url) => {
      const way = network.through({
        ask: (peer, decide) => {
          asked.push(kind + ": " + peer.hostname);
          decide(undefined);
        },
        proxy: proxies[kind],
      });
      try {
        const response = await way.fetch(url);
        return [response.status, await response.text()];
      } catch (error) {
        return [error.cause.message, ...(error.cause.challenge ? [error.cause.challenge] : [])];
      }
    };
    const connected = (kind, url) => new Promise((says) => {
      const socket = network
        .through({ ask: (peer, decide) => decide(undefined), proxy: proxies[kind] })
        .connect(url, { headers: {}, protocols: undefined });
      for (const type of ["open", "error"]) socket.addEventListener(type, () => says(type));
    });
    const said = {};
    const saying = async (name, what) => {
      heard.length = 0;
      said[name] = [await what, ...heard];
    };
    for (const kind of ["http", "https", "socks5"]) {
      await saying(kind, fetched(kind, "http://a.test/x?y"));
      await saying(kind + " to https", fetched(kind, "https://a.test/x"));
    }
    await saying("socks4", fetched("socks4", "http://localhost/x"));
    await saying("ws", connected("http", "ws://a.test/w"));
    await saying("wss", connected("http", "wss://a.test/w"));
    await saying("asking", fetched("asking", "http://a.test/x"));
    await saying("asking to https", fetched("asking", "https://a.test/x"));
    await saying("signed in", fetched("signedIn", "http://a.test/x"));
    await saying("signed in to https", fetched("signedIn", "https://a.test/x"));
    await saying("refused", fetched("http", "https://no.test/x"));
    await saying("refused by socks5", fetched("socks5", "http://no.test/x"));
    await saying("dead", fetched("dead", "http://a.test/x"));
    await saying("dead to https", fetched("dead", "https://a.test/x"));
    const reaches = [await network.reaches(proxies.http), await network.reaches(proxies.dead)];
    console.log(JSON.stringify({ asked, reaches, said }));
    process.exit();`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  const hello = [200, "hello"];
  assert.deepEqual(JSON.parse(ran.stdout), {
    // An HTTPS proxy's own certificate, then each site's behind any of them.
    asked: [
      "http: a.test",
      "https: 127.0.0.1",
      "https: 127.0.0.1",
      "https: a.test",
      "socks5: a.test",
      "signedIn: a.test",
    ],
    reaches: [true, false],
    said: {
      asking: [[407, "who?"], "proxy: GET http://a.test/x for a.test"],
      "asking to https": [
        ["net::ERR_TUNNEL_CONNECTION_FAILED", "Basic realm=office"],
        "proxy: CONNECT a.test:443 for a.test:443",
      ],
      dead: [["net::ERR_PROXY_CONNECTION_FAILED"]],
      "dead to https": [["net::ERR_PROXY_CONNECTION_FAILED"]],
      http: [
        hello,
        "proxy: GET http://a.test/x?y for a.test",
        "site: GET /x for a.test",
      ],
      "http to https": [
        hello,
        "proxy: CONNECT a.test:443 for a.test:443",
        "site: GET /x for a.test",
      ],
      https: [
        hello,
        "proxy: GET http://a.test/x?y for a.test",
        "site: GET /x for a.test",
      ],
      "https to https": [
        hello,
        "proxy: CONNECT a.test:443 for a.test:443",
        "site: GET /x for a.test",
      ],
      refused: [
        ["net::ERR_TUNNEL_CONNECTION_FAILED"],
        "proxy: CONNECT no.test:443 for no.test:443",
      ],
      "refused by socks5": [
        ["net::ERR_SOCKS_CONNECTION_FAILED"],
        "socks5: no.test",
      ],
      "signed in": [
        hello,
        "proxy: GET http://a.test/x for a.test",
        "site: GET /x for a.test",
      ],
      "signed in to https": [
        hello,
        "proxy: CONNECT a.test:443 for a.test:443",
        "site: GET /x for a.test",
      ],
      socks4: [hello, "socks4: 127.0.0.1", "site: GET /x for localhost"],
      socks5: [hello, "socks5: a.test", "site: GET /x?y for a.test"],
      "socks5 to https": [hello, "socks5: a.test", "site: GET /x for a.test"],
      ws: ["open", "proxy: CONNECT a.test:80 for a.test:80"],
      wss: ["open", "proxy: CONNECT a.test:443 for a.test:443"],
    },
  });
});

it("holds each site to its own name behind a proxy, whatever the proxy does", async () => {
  const folder = await mkdtemp(join(tmpdir(), "app-proxy-names-"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { default: dns } = await import("node:dns/promises");
    // A name that takes longer to find than a proxy takes to go.
    const { lookup } = dns;
    dns.lookup = async (...asked) => {
      await new Promise((later) => setTimeout(later, 200));
      return lookup(...asked);
    };
    const { appNetwork } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    const { selfSigned } = await import(${JSON.stringify(join(import.meta.dirname, "self-signed.fixture.ts"))});
    const http = await import("node:http");
    const https = await import("node:https");
    const net = await import("node:net");
    const tls = await import("node:tls");
    const heard = [];
    const listening = (server) => new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)));
    // The proxy's own certificate, which Node trusts, on the site it passes as.
    const certificate = selfSigned("localhost");
    tls.setDefaultCACertificates([certificate.cert]);
    const site = await listening(https.createServer(certificate, (request, response) => response.end("hello")));
    const proxy = http.createServer((request, response) => {
      heard.push(request.url + " for " + request.headers.host);
      response.end("hello");
    }).on("connect", (request, socket) => {
      const passing = net.connect(site, "127.0.0.1", () => {
        socket.write("HTTP/1.1 200 OK\\r\\n\\r\\n");
        socket.pipe(passing).pipe(socket);
      });
    });
    const going = net.createServer((socket) => setTimeout(() => socket.resetAndDestroy(), 50));
    const network = appNetwork();
    const fetched = async (kind, server, url) => {
      const way = network.through({
        ask: ({ error, hostname }, decide) => {
          heard.push(hostname + ": " + error);
          decide(error);
        },
        proxy: { host: "localhost", kind, port: server.address().port },
      });
      try {
        return await (await way.fetch(url)).text();
      } catch (error) {
        return error.cause.code ?? error.cause.message;
      }
    };
    await listening(proxy);
    await listening(going);
    const said = [
      await fetched("http", proxy, Object.assign(new URL("https://a.test/"), { hostname: "203.0.113.9" }).href),
      await fetched("http", proxy, "http://a.test//b.test/x"),
      await fetched("socks4", going, "http://localhost/"),
    ];
    console.log(JSON.stringify({ heard, said }));
    process.exit();`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    heard: [
      "203.0.113.9: ERR_TLS_CERT_ALTNAME_INVALID",
      "http://a.test//b.test/x for a.test",
    ],
    said: ["ERR_TLS_CERT_ALTNAME_INVALID", "hello", "ECONNRESET"],
  });
});

it("serves the app Node's own buffer with Electron's SlowBuffer, to require and import alike", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-buffer-"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    serveModules({}, {});
    const { createRequire } = await import("node:module");
    const node = process.getBuiltinModule("node:buffer");
    const required = createRequire(import.meta.url)("buffer");
    const imported = await import("node:buffer");
    const slow = new required.SlowBuffer(3);
    console.log(JSON.stringify({
      buffer: slow instanceof Buffer && slow.length === 3,
      equal: required.SlowBuffer.prototype.equal === undefined,
      names: Object.keys(node).every((name) => name === "SlowBuffer" || required[name] === node[name] && imported[name] === node[name]),
      one: imported.SlowBuffer === required.SlowBuffer && imported.default === required,
    }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    buffer: true,
    equal: true,
    names: true,
    one: true,
  });
});

it("lets the app add to Reflect, JSON and Math once lockdown froze them, as reflect-metadata does in Podman Desktop's main", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-namespaces-"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    // As lockdown leaves them: each member fixed, nothing added.
    const locked = [JSON, Math, Reflect].map((namespace) => Object.freeze(namespace));
    serveModules({}, {});
    Object.defineProperty(Reflect, "decorate", { value: () => "decorated" });
    JSON.pretty = (value) => JSON.stringify(value, null, 1);
    Math.double = (value) => value * 2;
    console.log(JSON.stringify({
      added: [Reflect.decorate(), JSON.pretty([]), Math.double(2)],
      locked: ["pretty", "double", "decorate"].map((name, index) => name in locked[index]),
      replaced: Reflect.defineProperty(Reflect, "get", { value: () => "theirs" }),
      text: String(Math),
    }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    added: ["decorated", "[]", 4],
    locked: [false, false, false],
    replaced: false,
    text: "[object Math]",
  });
});

/** The lines of @electron/remote's server that tell a page of an object. */
const REMOTE_SERVER = `
const REMOTE = "REMOTE_BROWSER_MEMBER_GET";
exports.typeOf = (object, name) => {
  const descriptor = Object.getOwnPropertyDescriptor(object, name);
  let type;
  if (descriptor.get === undefined && typeof object[name] === 'function') {
    type = 'method';
  } else {
    type = 'get';
  }
  return type;
};
`;

const BUNDLED = (test: string) =>
  `const R="REMOTE_BROWSER_MEMBER_GET";exports.typeOf=(e,t)=>{const $r=Object.getOwnPropertyDescriptor(e,t);return ${test}?"method":"get"};`;

/** The same, by who wrote it. */
const REMOTE_SERVERS = {
  bun: BUNDLED('$r.get===void 0&&typeof e[t]==="function"'),
  esbuild: BUNDLED('$r.get===void 0&&typeof e[t]=="function"'),
  // Webpack's `eval` devtool, whose modules are strings.
  evaluated: `eval(${JSON.stringify(BUNDLED('void 0===$r.get&&"function"==typeof e[t]'))});`,
  published: REMOTE_SERVER,
  webpack: BUNDLED('void 0===$r.get&&"function"==typeof e[t]'),
};

/**
 * A module that names the server's message and tests a member's member.
 */
const REMOTE_MENTIONED = `
// REMOTE_BROWSER_MEMBER_GET
const a = { d: {} };
const e = { t: () => {} };
const t = "t";
module.exports = a.d.get === undefined && typeof e[t] === "function";
`;

it("has @electron/remote tell a page that a lockdown accessor is the method it gives", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-remote-"));
  await Promise.all(
    Object.entries(REMOTE_SERVERS).map(([name, source]) =>
      writeFile(join(folder, `${name}.cjs`), source),
    ),
  );
  // Another module that names the server's message, with what looks like its
  // test: left as it is.
  const other = `REMOTE_BROWSER_MEMBER_GET void 0===r.get&&"function"==typeof e[t]`;
  await writeFile(join(folder, "other.json"), JSON.stringify({ other }));
  await writeFile(join(folder, "member.cjs"), REMOTE_MENTIONED);
  // A run of text a pattern could be slow in, as a bundle's data is.
  await writeFile(join(folder, "data.cjs"), "// REMOTE_BROWSER_MEMBER_GET ");
  await appendFile(join(folder, "data.cjs"), Buffer.alloc(200_000, "a"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    serveModules({}, {});
    // As lockdown leaves Function.prototype: an accessor to Function, so an
    // app may still set the name on a function of its own.
    const locked = Object.defineProperty({ get value() { return 1; }, method() {} }, "constructor", { get: Object.assign(() => Function, { originalValue: Function }) });
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    const types = (file) => ["constructor", "method", "value"].map((name) => require(file).typeOf(locked, name)).join();
    console.log(JSON.stringify({
      data: Object.keys(require("./data.cjs")),
      member: require("./member.cjs"),
      other: require("./other.json").other,
      types: ${JSON.stringify(Object.keys(REMOTE_SERVERS))}.map((name) => types("./" + name + ".cjs")),
    }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    data: [],
    member: true,
    other,
    types: Object.keys(REMOTE_SERVERS).map(() => "method,method,get"),
  });
});

/** VS Code's interceptor of an ESM `import` of `vscode`, not minified. */
const VSCODE_ESM_UNMINIFIED = `
import * as mod from "node:module";
class EsmVscodeInterceptor {
  static _createDataUri(source) {
    return "data:text/javascript;base64," + Buffer.from(source).toString("base64");
  }
  static _loaderScript = \`
    let lookup;
    export const initialize = async (context) => {
      let requestIds = 0;
      const { port } = context;
      const pendingRequests = new Map();
      port.onmessage = (event) => {
        const { id, url } = event.data;
        pendingRequests.get(id)?.(url);
      };
      lookup = (url) => {
        const myId = requestIds++;
        return new Promise((resolve) => {
          pendingRequests.set(myId, resolve);
          port.postMessage({ id: myId, url });
        });
      };
    };
    export const resolve = async (specifier, context, nextResolve) => {
      if (specifier !== "vscode" || !context.parentURL) {
        return nextResolve(specifier, context);
      }
      const otherUrl = await lookup(context.parentURL);
      return { url: otherUrl, shortCircuit: true };
    };
  \`;
  static _vscodeImportFnName = "_VSCODE_IMPORT_VSCODE_API";
  install(value) {
    const api = { answer: value };
    globalThis[EsmVscodeInterceptor._vscodeImportFnName] = () => api;
    const { port2, port1 } = new MessageChannel();
    port1.onmessage = (event) => {
      const { id } = event.data;
      const source = \`const api = globalThis.\${EsmVscodeInterceptor._vscodeImportFnName}(); export const answer = api.answer;\`;
      port1.postMessage({ id, url: EsmVscodeInterceptor._createDataUri(source) });
    };
    mod.register(
      EsmVscodeInterceptor._createDataUri(EsmVscodeInterceptor._loaderScript),
      {
        parentURL: import.meta.url,
        data: { port: port2 },
        transferList: [port2],
      },
    );
    return () => {
      port1.close();
      port2.close();
    };
  }
}
export const install = (value) => new EsmVscodeInterceptor().install(value);
`;

/**
 * The same as esbuild minifies extensionHostProcess.js, with a port named as
 * it names some: ending in `$`.
 */
const VSCODE_ESM_MINIFIED = `import*as Wte from"node:module";class Au{static _createDataUri(t){return\`data:text/javascript;base64,\${Buffer.from(t).toString("base64")}\`}static{this._loaderScript="export const resolve=async(s,c,n)=>n(s,c);"}static{this._vscodeImportFnName="_VSCODE_IMPORT_VSCODE_API"}_installInterceptor(v){const api={answer:v};globalThis[Au._vscodeImportFnName]=()=>api;const{port1:n,port2:s$}=new MessageChannel;const o=n;o.onmessage=a=>{const{id:l}=a.data;const A=Au._createDataUri(\`const x=globalThis.\${Au._vscodeImportFnName}();export const answer=x.answer;\`);n.postMessage({id:l,url:A})},Wte.register(Au._createDataUri(Au._loaderScript),{parentURL:import.meta.url,data:{port:s$},transferList:[s$]});return()=>{n.close(),s$.close()}}}export const install=v=>new Au()._installInterceptor(v);`;

/**
 * The same with its private names mangled, as in VS Code's own release build.
 * What it answers differs too: Node loads a `data:` module once per source.
 */
const VSCODE_ESM_MANGLED = VSCODE_ESM_MINIFIED.replaceAll("_createDataUri", "l")
  .replaceAll("_loaderScript", "m$")
  .replace("const x=", "var x=");

it("answers an ESM import of vscode as VS Code's interceptor does, without waiting on its worker", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-vscode-esm-"));
  await writeFile(join(folder, "unminified.mjs"), VSCODE_ESM_UNMINIFIED);
  await writeFile(join(folder, "minified.mjs"), VSCODE_ESM_MINIFIED);
  await writeFile(join(folder, "mangled.mjs"), VSCODE_ESM_MANGLED);
  await writeFile(
    join(folder, "mentioned.mjs"),
    `export const name = "_VSCODE_IMPORT_VSCODE_API";`,
  );
  await writeFile(
    join(folder, "ext-a.mjs"),
    `import { answer } from "vscode"; export const result = answer;`,
  );
  await writeFile(
    join(folder, "ext-b.mjs"),
    `import { answer } from "vscode"; export const result = answer;`,
  );
  await writeFile(
    join(folder, "ext-c.mjs"),
    `import { answer } from "vscode"; export const result = answer;`,
  );
  await writeFile(join(folder, "ext-d.mjs"), `import "vscode";`);
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    serveModules({}, {});
    const { install: installUnminified } = await import("./unminified.mjs");
    const disposeUnminified = installUnminified("unminified");
    const first = (await import("./ext-a.mjs")).result;
    disposeUnminified();
    const { install: installMinified } = await import("./minified.mjs");
    const disposeMinified = installMinified("minified");
    const second = (await import("./ext-b.mjs")).result;
    disposeMinified();
    const { install: installMangled } = await import("./mangled.mjs");
    const disposeMangled = installMangled("mangled");
    const third = (await import("./ext-c.mjs")).result;
    disposeMangled();
    const mentioned = (await import("./mentioned.mjs")).name;
    const closed = await import("./ext-d.mjs").catch((error) => error.code);
    console.log(JSON.stringify({ closed, first, mentioned, second, third }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    closed: "ERR_MODULE_NOT_FOUND",
    first: "unminified",
    mentioned: "_VSCODE_IMPORT_VSCODE_API",
    second: "minified",
    third: "mangled",
  });
});

/** VS Code's proxy agent, by who wrote it: the part that picks an agent. */
const VSCODE_PROXIES = {
  esbuild:
    'var m=require("https"),R=require("http");exports.pick=(o,t)=>{let d=null;const l=t.originalAgent,$A=o?m.globalAgent:R.globalAgent;d=l===!1?new $A.constructor:l||$A;return d};',
  published: `
const https_1 = { default: require("https") };
const http_1 = { default: require("http") };
exports.pick = (secureEndpoint, opts) => {
  let agent = null;
  const originalAgent = opts.originalAgent;
  const defaultAgent = secureEndpoint ? https_1.default.globalAgent : http_1.default.globalAgent;
  agent = originalAgent === false ? new defaultAgent.constructor() : (originalAgent || defaultAgent);
  return agent;
};`,
  webpack:
    'var m=require("https"),R=require("http");exports.pick=(o,t)=>{let d=null;{const l=t.originalAgent,A=o?m.globalAgent:R.globalAgent;d=!1===l?new A.constructor:l||A}return d};',
};

it("has VS Code's proxy agent make the agent of a request with `agent: false`, whose constructor the sandbox seals", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-vscode-proxy-"));
  await Promise.all(
    Object.entries(VSCODE_PROXIES).map(([name, source]) =>
      writeFile(join(folder, `${name}.cjs`), source),
    ),
  );
  // Another module's constructor, called by the same name: left as it is.
  await writeFile(
    join(folder, "mentioned.cjs"),
    `const originalAgent = false; const defaultAgent = { constructor: class Own {} };
    module.exports = (originalAgent === false ? new defaultAgent.constructor() : defaultAgent).constructor.name;`,
  );
  // A run of text a pattern could be slow in, as a bundle's data is.
  await writeFile(join(folder, "data.cjs"), "// originalAgent ");
  await appendFile(join(folder, "data.cjs"), Buffer.alloc(200_000, "a"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    serveModules({}, {});
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    const http = require("http");
    const https = require("https");
    // As the sandbox leaves them.
    for (const { Agent } of [http, https]) {
      Object.defineProperty(Agent.prototype, "constructor", { value: function () { throw new Error("sealed"); } });
    }
    const given = new http.Agent();
    const picks = (file) => {
      const { pick } = require(file);
      const plain = pick(false, { originalAgent: false });
      const secure = pick(true, { originalAgent: false });
      return [
        plain instanceof http.Agent && !(plain instanceof https.Agent) && plain !== http.globalAgent,
        secure instanceof https.Agent && secure !== https.globalAgent,
        pick(false, { originalAgent: given }) === given,
        pick(true, {}) === https.globalAgent,
      ].join();
    };
    console.log(JSON.stringify({
      data: Object.keys(require("./data.cjs")),
      mentioned: require("./mentioned.cjs"),
      picks: ${JSON.stringify(Object.keys(VSCODE_PROXIES))}.map((name) => picks("./" + name + ".cjs")),
    }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    data: [],
    mentioned: "Own",
    picks: Object.keys(VSCODE_PROXIES).map(() => "true,true,true,true"),
  });
});

/** VS Code's handler of its webviews' files, by who wrote it. */
const VSCODE_WEBVIEWS = {
  minified:
    'const f=new Map([["/service-worker.js",{mime:"application/javascript"}]]);exports.respond=s=>{const r=f.get("/service-worker.js");return new Response(s.value.buffer.buffer,{headers:{"Content-Type":r.mime}})};',
  published: `
const files = new Map([['/service-worker.js', { mime: 'application/javascript' }]]);
exports.respond = ($content) => {
  const entry = files.get('/service-worker.js');
  return new Response($content.value.buffer.buffer, {
    headers: { 'Content-Type': entry.mime },
  });
};`,
  // As later versions have it: left as it is.
  since:
    'const f=new Map([["/service-worker.js",{mime:"application/javascript"}]]);exports.respond=s=>new Response(s.value.buffer,{headers:{"Content-Type":f.get("/service-worker.js").mime}});',
};

it("has VS Code answer for a webview's file with its own bytes, not the buffer it shares", async () => {
  const folder = await mkdtemp(join(tmpdir(), "served-vscode-webview-"));
  await Promise.all(
    Object.entries(VSCODE_WEBVIEWS).map(([name, source]) =>
      writeFile(join(folder, `${name}.cjs`), source),
    ),
  );
  // Another answer in such a module, whose buffer is meant whole.
  await writeFile(
    join(folder, "whole.cjs"),
    `const file = "/service-worker.js";
    exports.respond = ({ value }) => new Response(value.buffer.buffer, { headers: { file } });`,
  );
  // A run of text a pattern could be slow in, as a bundle's data is.
  await writeFile(join(folder, "data.cjs"), "// /service-worker.js ");
  await appendFile(join(folder, "data.cjs"), Buffer.alloc(200_000, "a"));
  const script = join(folder, "app.mjs");
  await writeFile(
    script,
    `const { serveModules } = await import(${JSON.stringify(join(import.meta.dirname, "host-hand-offs.ts"))});
    serveModules({}, {});
    const { createRequire } = await import("node:module");
    const require = createRequire(import.meta.url);
    const shared = Buffer.from("other|const ok = true;|other");
    const buffer = new Uint8Array(new Uint8Array(shared).buffer).subarray(6, 22);
    const answers = (name) => require("./" + name + ".cjs").respond({ value: { buffer } }).text();
    console.log(JSON.stringify({
      data: Object.keys(require("./data.cjs")),
      files: await Promise.all(${JSON.stringify(Object.keys(VSCODE_WEBVIEWS))}.map(answers)),
      whole: await answers("whole"),
    }));`,
  );
  const ran = runAsNode(script);
  await rm(folder, { force: true, recursive: true });

  assert.equal(ran.stderr, "");
  assert.deepEqual(JSON.parse(ran.stdout), {
    data: [],
    files: Object.keys(VSCODE_WEBVIEWS).map(() => "const ok = true;"),
    whole: "other|const ok = true;|other",
  });
});

const runAsNode = (script: string) =>
  spawnSync(process.execPath, ["--no-warnings", script], {
    encoding: "utf8",
    // Node on the engine's program too.
    // biome-ignore lint/style/noProcessEnv: the test's own
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
