import { describe, expect, it } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { MOST_UNTAKEN } from "./body-flow.ts";
import { fetchWithFiles, fileOf } from "./file-fetch.ts";
import { NETWORK } from "./network.fixture.ts";
import type { ProtocolRequest } from "./protocol.ts";
import { createProtocols } from "./protocol.ts";

const setUp = () => {
  const sent: ProtocolRequest[] = [];
  const warned: string[] = [];
  const protocols = createProtocols(
    (request) => sent.push(request),
    () => NETWORK,
    (why) => warned.push(why),
  );
  return { protocols, sent, warned };
};

const get = (url: string, session = "") => ({
  headers: [["accept", "*/*"]] as [string, string][],
  method: "GET",
  request: 1,
  session,
  url,
});

const types = (sent: readonly ProtocolRequest[]) =>
  sent.map(({ type }) => type);

/** Once everything that can go on without the engine has. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe(createProtocols, () => {
  it("serves file: in each session it makes, as Electron does", async () => {
    const { protocols, sent } = setUp();

    protocols.forSession("");
    protocols.forSession("persist:other");
    await protocols.answer(get("file:///opt/app/index.html"));

    expect(sent).toEqual([
      { scheme: "file", session: "", type: "handle_protocol" },
      { scheme: "file", session: "persist:other", type: "handle_protocol" },
      {
        file: "/opt/app/index.html",
        headers: [],
        request: 1,
        status: 200,
        type: "protocol_response",
      },
    ]);
  });

  it("asks a handler and streams its response", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    const asked: string[] = [];
    protocol.handle("app", (request) => {
      asked.push(`${request.method} ${request.url}`);
      return new Response("hi", {
        headers: { "content-type": "text/plain" },
        status: 201,
      });
    });
    sent.length = 0;

    await protocols.answer(get("app://localhost/a"));

    expect(asked).toEqual(["GET app://localhost/a"]);
    expect(sent).toEqual([
      {
        headers: [["content-type", "text/plain"]],
        request: 1,
        status: 201,
        stream: true,
        type: "protocol_response",
      },
      { data: "aGk=", request: 1, type: "protocol_data" },
      { request: 1, type: "protocol_end" },
    ]);
  });

  it("sends no more than the page has room for", async () => {
    const { protocols, sent } = setUp();
    let made = 0;
    protocols.forSession("").handle(
      "app",
      () =>
        new Response(
          new ReadableStream({
            pull: (controller) => {
              made += 1;
              if (made > 5) {
                controller.close();
              } else {
                controller.enqueue(new Uint8Array(MOST_UNTAKEN));
              }
            },
          }),
        ),
    );
    sent.length = 0;

    const answered = protocols.answer(get("app://localhost/a"));
    await settled();
    expect(types(sent)).toEqual(["protocol_response", "protocol_data"]);

    protocols.taken(1, MOST_UNTAKEN);
    await settled();
    expect(types(sent)).toEqual([
      "protocol_response",
      "protocol_data",
      "protocol_data",
    ]);

    for (let piece = 0; piece < 4; piece += 1) {
      protocols.taken(1, MOST_UNTAKEN);
      await settled();
    }
    await answered;
    expect(types(sent)).toEqual([
      "protocol_response",
      "protocol_data",
      "protocol_data",
      "protocol_data",
      "protocol_data",
      "protocol_data",
      "protocol_end",
    ]);
  });

  it("stops the handler's body when the page leaves, and ends the answer", async () => {
    const { protocols, sent } = setUp();
    let stopped = 0;
    const endless = (piece: Uint8Array) =>
      new Response(
        new ReadableStream({
          cancel: () => {
            stopped += 1;
          },
          start: (controller) => {
            controller.enqueue(piece);
          },
        }),
      );
    const protocol = protocols.forSession("");
    protocol.handle("quiet", () => endless(new Uint8Array(1)));
    protocol.handle("full", () => endless(new Uint8Array(MOST_UNTAKEN)));

    // One waits for the body's next piece, one for the page to take the last.
    for (const url of ["quiet://a/", "full://a/"]) {
      sent.length = 0;
      const answered = protocols.answer(get(url));
      await settled();
      protocols.canceled(1);
      await answered;
      expect(types(sent)).toEqual([
        "protocol_response",
        "protocol_data",
        "protocol_end",
      ]);
    }
    expect(stopped).toBe(2);
  });

  it("stops a body that holds what can't be sent", async () => {
    const { protocols, sent } = setUp();
    let stopped = false;
    protocols.forSession("").handle(
      "app",
      () =>
        new Response(
          new ReadableStream({
            cancel: () => {
              stopped = true;
            },
            start: (controller) => {
              controller.enqueue(5);
            },
          }),
        ),
    );
    sent.length = 0;

    await protocols.answer(get("app://localhost/a"));

    expect(types(sent)).toEqual(["protocol_response", "protocol_end"]);
    expect(stopped).toBe(true);
  });

  it("sends none of a body whose page left before the handler answered", async () => {
    const { protocols, sent } = setUp();
    const { promise, resolve } = Promise.withResolvers<Response>();
    protocols.forSession("").handle("app", () => promise);
    sent.length = 0;

    const answered = protocols.answer(get("app://localhost/a"));
    protocols.canceled(1);
    resolve(new Response("hi"));
    await answered;

    expect(types(sent)).toEqual(["protocol_response", "protocol_end"]);
  });

  it("hands the engine a file the handler fetched with net.fetch, with its type and the handler's headers", async () => {
    const { protocols, sent } = setUp();
    const folder = await mkdtemp(`${tmpdir()}/protocol-`);
    await Bun.write(`${folder}/main.js`, "export {};");
    protocols.forSession("").handle("app", async () => {
      const fetched = await fetchWithFiles(
        NETWORK,
        new Request(`file://${folder}/main.js`),
      );
      fetched.headers.set("cross-origin-opener-policy", "same-origin");
      return fetched;
    });
    sent.length = 0;

    await protocols.answer(get("app://localhost/main.js"));

    expect(sent).toEqual([
      {
        file: `${folder}/main.js`,
        headers: [
          ["content-type", "text/javascript;charset=utf-8"],
          ["cross-origin-opener-policy", "same-origin"],
        ],
        request: 1,
        status: 200,
        type: "protocol_response",
      },
    ]);
  });

  it("gives a handler the request's body and headers", async () => {
    const { protocols } = setUp();
    let seen = "";
    protocols.forSession("").handle("https", async (request) => {
      seen = `${request.headers.get("x-a")} ${await request.text()}`;
      return new Response(null, { status: 204 });
    });

    await protocols.answer({
      body: Buffer.from("hello").toString("base64"),
      headers: [["x-a", "1"]],
      method: "POST",
      request: 4,
      session: "",
      url: "https://a.test/",
    });

    expect(seen).toBe("1 hello");
  });

  it("answers an empty body whole", async () => {
    const { protocols, sent } = setUp();
    protocols
      .forSession("")
      .handle("app", () => new Response(null, { status: 204 }));
    sent.length = 0;

    await protocols.answer(get("app://localhost/"));

    expect(sent).toEqual([
      {
        body: "",
        headers: [],
        request: 1,
        status: 204,
        type: "protocol_response",
      },
    ]);
  });

  it("fails the request when the handler throws or answers an error", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    protocol.handle("app", () => {
      throw new Error("no such page");
    });
    protocol.handle("other", () => Response.error());
    sent.length = 0;

    await protocols.answer(get("app://localhost/"));
    await protocols.answer({ ...get("other://x/"), request: 2 });

    expect(sent).toEqual([
      { error: "no such page", request: 1, type: "protocol_response" },
      {
        error: "the other: handler answered with a network error",
        request: 2,
        type: "protocol_response",
      },
    ]);
  });

  it("fails the request when the handler answers with no response", async () => {
    const { protocols, sent } = setUp();
    protocols.forSession("").handle("app", () => undefined as never);
    sent.length = 0;

    await protocols.answer(get("app://localhost/unknown"));

    expect(sent).toEqual([
      { error: expect.any(String), request: 1, type: "protocol_response" },
    ]);
  });

  it("finds no file in a source for a path that doesn't decode", async () => {
    const { protocols, sent } = setUp();
    protocols.forSession("").registerSource("app", {
      routes: [{ source: { root: "/opt/app", type: "directory" } }],
    });
    sent.length = 0;

    await protocols.answer(get("app://localhost/100%.png"));

    expect(sent).toEqual([
      {
        error: "net::ERR_FILE_NOT_FOUND",
        request: 1,
        type: "protocol_response",
      },
    ]);
  });

  it("handles a scheme once, until it is unhandled", () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    const handler = () => new Response("");

    expect(protocol.handle("app", handler)).toBeUndefined();
    expect(() => protocol.handle("app", handler)).toThrow(
      "Failed to register protocol: app",
    );
    expect(protocol.isProtocolHandled("app")).toBe(true);
    protocol.unhandle("app");
    expect(protocol.isProtocolHandled("app")).toBe(false);
    expect(sent.slice(1)).toEqual([
      { scheme: "app", session: "", type: "handle_protocol" },
      { scheme: "app", session: "", type: "unhandle_protocol" },
    ]);
  });

  it("keeps file: served when the app's own file: handler goes", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    protocol.handle("file", () => new Response("mine"));
    protocol.unhandle("file");
    sent.length = 0;

    await protocols.answer(get("file:///a"));

    expect(sent).toEqual([
      {
        file: "/a",
        headers: [],
        request: 1,
        status: 200,
        type: "protocol_response",
      },
    ]);
  });

  it("keeps sessions' handlers apart", async () => {
    const { protocols, sent } = setUp();
    protocols.forSession("persist:a").handle("app", () => new Response("a"));
    protocols.forSession("");
    sent.length = 0;

    await protocols.answer(get("app://x/"));

    expect(sent).toEqual([
      {
        error: "nothing handles app: in this session",
        request: 1,
        type: "protocol_response",
      },
    ]);
  });

  it("asks a scheme's interceptor ahead of its handler, until it is unintercepted", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    protocol.handle("app", () => new Response("handled"));

    expect(protocol.intercept("app", () => new Response("intercepted"))).toBe(
      true,
    );
    expect(protocol.intercept("app", () => new Response("again"))).toBe(false);
    expect(protocol.isIntercepted("app")).toBe(true);
    sent.length = 0;
    await protocols.answer(get("app://x/"));
    expect(protocol.unintercept("app")).toBe(true);
    expect(protocol.unintercept("app")).toBe(false);
    await protocols.answer({ ...get("app://x/"), request: 2 });

    expect(sent.filter(({ type }) => type === "protocol_data")).toEqual([
      {
        data: Buffer.from("intercepted").toString("base64"),
        request: 1,
        type: "protocol_data",
      },
      {
        data: Buffer.from("handled").toString("base64"),
        request: 2,
        type: "protocol_data",
      },
    ]);
    expect(sent.some(({ type }) => type === "unhandle_protocol")).toBe(false);
  });

  it("sends an intercepted scheme's requests to the app only while it is intercepted", () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    sent.length = 0;

    protocol.intercept("https", () => new Response(""));
    protocol.unintercept("https");

    expect(sent).toEqual([
      { scheme: "https", session: "", type: "handle_protocol" },
      { scheme: "https", session: "", type: "unhandle_protocol" },
    ]);
  });

  it("keeps an interceptor for a scheme the engine answers itself, without asking for it", () => {
    const { protocols, sent, warned } = setUp();
    const protocol = protocols.forSession("");

    expect(protocol.interceptFileProtocol("about", () => undefined)).toBe(true);
    expect(protocol.isProtocolIntercepted("about")).toBe(true);
    expect(protocol.uninterceptProtocol("about")).toBe(true);

    expect(types(sent)).toEqual(["handle_protocol"]);
    expect(warned).toEqual([
      "the app's handler for about: never runs: the engine answers that scheme itself",
    ]);
  });

  it("serves file: from the file system again once its interceptor goes", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    protocol.intercept("file", () => new Response(null, { status: 204 }));
    sent.length = 0;

    await protocols.answer(get("file:///a"));
    protocol.unintercept("file");
    await protocols.answer({ ...get("file:///a"), request: 2 });

    expect(sent).toEqual([
      {
        body: "",
        headers: [],
        request: 1,
        status: 204,
        type: "protocol_response",
      },
      {
        file: "/a",
        headers: [],
        request: 2,
        status: 200,
        type: "protocol_response",
      },
    ]);
  });

  it("serves a registered source's files for the engine to read", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    protocol.registerSource("app", {
      routes: [
        { source: { root: "/opt/app/dist", type: "directory" } },
        {
          match: { path: "/assets/" },
          source: {
            headers: { "cache-control": "max-age=60" },
            root: "/opt/app/assets",
            type: "directory",
          },
        },
        {
          match: { host: "Docs", path: "/" },
          source: { index: "", root: "/opt/app/docs", type: "directory" },
        },
      ],
    });
    sent.length = 0;

    await protocols.answer(get("app://main/"));
    await protocols.answer({
      ...get("app://main/assets/a%20b.png"),
      request: 2,
    });
    await protocols.answer({ ...get("app://docs/guide.html"), request: 3 });

    expect(sent).toEqual([
      {
        file: "/opt/app/dist/index.html",
        headers: [],
        request: 1,
        status: 200,
        type: "protocol_response",
      },
      {
        file: "/opt/app/assets/a b.png",
        headers: [["cache-control", "max-age=60"]],
        request: 2,
        status: 200,
        type: "protocol_response",
      },
      {
        file: "/opt/app/docs/guide.html",
        headers: [],
        request: 3,
        status: 200,
        type: "protocol_response",
      },
    ]);
  });

  it("fails what a source doesn't serve, as Electron's file loader does", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    protocol.registerSource("app", {
      routes: [
        {
          match: { path: "/ui/" },
          source: { index: "", root: "/opt/app/ui", type: "directory" },
        },
      ],
    });
    sent.length = 0;

    await protocols.answer(get("app://main/ui/..%2Fsecret"));
    await protocols.answer({ ...get("app://main/other"), request: 2 });
    await protocols.answer({ ...get("app://main/ui/"), request: 3 });
    await protocols.answer({
      ...get("app://main/ui/a.js"),
      method: "POST",
      request: 4,
    });

    expect(sent).toEqual(
      [1, 2, 3, 4].map((request) => ({
        error: "net::ERR_FILE_NOT_FOUND",
        request,
        type: "protocol_response",
      })),
    );
  });

  it("keeps a source as the scheme's one handler, until it is unhandled", () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    const source = {
      routes: [{ source: { root: "/opt/app", type: "directory" } }],
    };
    sent.length = 0;

    protocol.registerSource("app", source);

    expect(protocol.getSource("app")).toEqual(source);
    expect(protocol.isProtocolHandled("app")).toBe(true);
    expect(() => protocol.handle("app", () => new Response(""))).toThrow(
      "Failed to register protocol: app",
    );
    expect(() =>
      protocol.registerSource("other", {
        routes: [{ source: { root: "dist", type: "directory" } }],
      }),
    ).toThrow("a source's root must be an absolute path");
    protocol.unhandle("app");
    expect(protocol.getSource("app")).toBeNull();
    expect(sent).toEqual([
      { scheme: "app", session: "", type: "handle_protocol" },
      { scheme: "app", session: "", type: "unhandle_protocol" },
    ]);
  });

  it("fails a file: URL that names another host", async () => {
    const { protocols, sent } = setUp();
    protocols.forSession("");
    sent.length = 0;

    await protocols.answer(get("file://elsewhere/a"));

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ request: 1, type: "protocol_response" });
    expect(sent[0]).toHaveProperty("error");
  });
});

/** What the page asked, for an answer that doesn't heed it. */
const PAGE = new Request("app://main/");

describe("the protocol registrations before protocol.handle", () => {
  it("answers a registerFileProtocol scheme with the file its handler names", async () => {
    const dir = await mkdtemp(`${tmpdir()}/legacy-protocol-`);
    await Bun.write(`${dir}/index.html`, "<title>Element</title>");
    const { protocols } = setUp();
    const protocol = protocols.forSession("");

    expect(
      protocol.registerFileProtocol("vector", (request, callback) => {
        const { pathname } = new URL((request as { url: string }).url);
        callback({ path: `${dir}${pathname}` });
      }),
    ).toBe(true);
    expect(protocol.isProtocolRegistered("vector")).toBe(true);
    expect(protocol.isProtocolHandled("vector")).toBe(true);

    expect(protocol.unregisterProtocol("vector")).toBe(true);
    expect(protocol.isProtocolHandled("vector")).toBe(false);
  });

  // Electron reads files itself, so the handler never runs: r2modman's would
  // answer its own page with nothing on Linux.
  it("takes a registered file: handler, and still reads files itself", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    const asked: unknown[] = [];

    expect(
      protocol.registerFileProtocol("file", (request, callback) => {
        asked.push(request);
        callback("/no/such/file");
      }),
    ).toBe(true);
    expect(protocol.registerFileProtocol("file", () => undefined)).toBe(false);
    sent.length = 0;
    await protocols.answer(get("file:///opt/app/index.html"));

    expect(asked).toEqual([]);
    expect(sent).toEqual([
      {
        file: "/opt/app/index.html",
        headers: [],
        request: 1,
        status: 200,
        type: "protocol_response",
      },
    ]);
    expect(protocol.isProtocolRegistered("file")).toBe(true);
  });

  it("keeps protocol.handle's file: handler when a registered one goes", async () => {
    const { protocols } = setUp();
    const protocol = protocols.forSession("");
    let asked = 0;
    protocol.handle("file", () => {
      asked += 1;
      return new Response("mine");
    });

    protocol.registerFileProtocol("file", () => undefined);
    expect(protocol.unregisterProtocol("file")).toBe(true);
    await protocols.answer(get("file:///opt/app/index.html"));

    expect(asked).toBe(1);
  });

  it("intercepts a scheme with each kind of answer", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");

    expect(
      protocol.interceptStringProtocol("https", (_request, callback) => {
        callback({ data: "mine", mimeType: "text/plain" });
      }),
    ).toBe(true);
    expect(protocol.isProtocolIntercepted("https")).toBe(true);
    expect(protocol.interceptBufferProtocol("https", () => undefined)).toBe(
      false,
    );
    sent.length = 0;
    await protocols.answer(get("https://a.test/"));
    expect(protocol.uninterceptProtocol("https")).toBe(true);

    expect(sent).toEqual([
      {
        headers: [["content-type", "text/plain; charset=utf-8"]],
        request: 1,
        status: 200,
        stream: true,
        type: "protocol_response",
      },
      {
        data: Buffer.from("mine").toString("base64"),
        request: 1,
        type: "protocol_data",
      },
      { request: 1, type: "protocol_end" },
      { scheme: "https", session: "", type: "unhandle_protocol" },
    ]);
    expect(protocol.isProtocolIntercepted("https")).toBe(false);
  });

  it("gives each kind of answer as a response", async () => {
    const { legacyResponse } = await import("./protocol.ts");

    const text = await legacyResponse(
      NETWORK,
      "string",
      { charset: "utf-16", data: "hi", mimeType: "text/plain" },
      PAGE,
    );
    expect(await text.text()).toBe("hi");
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-16");
    const dir = await mkdtemp(`${tmpdir()}/legacy-file-`);
    await writeFile(`${dir}/index.html`, "<title>Element</title>");
    await writeFile(`${dir}/app.MJS`, "export {};");
    await writeFile(`${dir}/data.unknown`, "?");
    const page = await legacyResponse(
      NETWORK,
      "file",
      `${dir}/index.html`,
      PAGE,
    );
    expect(page.headers.get("content-type")).toBe("text/html;charset=utf-8");
    // The engine reads it, ranges and all, as a file net.fetch answered.
    expect(fileOf(page)).toBe(`${dir}/index.html`);
    expect(await page.text()).toBe("<title>Element</title>");
    expect(
      (
        await legacyResponse(NETWORK, "file", `${dir}/app.MJS`, PAGE)
      ).headers.get("content-type"),
    ).toBe("text/javascript;charset=utf-8");
    const other = await legacyResponse(
      NETWORK,
      "file",
      `${dir}/data.unknown`,
      PAGE,
    );
    expect(other.headers.get("content-type")).toBeNull();
    expect(await other.text()).toBe("?");
  });

  it("shows an answer that names no type as HTML in UTF-8, as Electron does", async () => {
    const { legacyResponse } = await import("./protocol.ts");
    const typeOf = async (answer: Parameters<typeof legacyResponse>[2]) =>
      (await legacyResponse(NETWORK, "string", answer, PAGE)).headers.get(
        "content-type",
      );

    expect(await typeOf("<h1>é</h1>")).toBe("text/html; charset=utf-8");
    expect(await typeOf(Buffer.from("<h1>é</h1>"))).toBe(
      "text/html; charset=utf-8",
    );
    expect(await typeOf({ data: "é", mimeType: "text/javascript" })).toBe(
      "text/javascript; charset=utf-8",
    );
    // A page's WebAssembly.compileStreaming takes no other spelling.
    expect(await typeOf({ data: "", mimeType: "application/wasm" })).toBe(
      "application/wasm",
    );
    expect(
      await typeOf({
        data: "",
        headers: { "Content-Type": "text/css; charset=latin1" },
        mimeType: "text/html",
      }),
    ).toBe("text/css; charset=latin1");
  });

  it("fails the request for an answer with an error or no file, as Electron does", async () => {
    const { protocols, sent } = setUp();
    const protocol = protocols.forSession("");
    protocol.registerStringProtocol("app", (_request, callback) => {
      callback({ error: -6 });
    });
    protocol.registerFileProtocol("files", (_request, callback) => {
      callback("/no/such/file");
    });
    protocol.registerFileProtocol("directories", (_request, callback) => {
      callback(tmpdir());
    });
    protocol.registerHttpProtocol("web", (_request, callback) => {
      callback({});
    });
    sent.length = 0;

    for (const scheme of ["app", "files", "directories", "web"]) {
      await protocols.answer(get(`${scheme}://main/`));
    }

    expect(sent).toEqual(
      [
        "the handler answered with net error -6",
        "net::ERR_FILE_NOT_FOUND",
        "net::ERR_FILE_NOT_FOUND",
        "the handler answered with no url",
      ].map((error) => ({ error, request: 1, type: "protocol_response" })),
    );
  });

  it("sends registerHttpProtocol's request as the page made it, with the handler's upload", async () => {
    const seen: unknown[] = [];
    using server = Bun.serve({
      fetch: async (request) => {
        seen.push([
          request.method,
          request.headers.get("x-token"),
          request.headers.get("content-type"),
          await request.text(),
        ]);
        return new Response("ok");
      },
      port: 0,
    });
    const url = `http://localhost:${server.port}/`;
    const { protocols } = setUp();
    const answers = [
      { uploadData: { contentType: "text/x-app", data: "mine" }, url },
      { url },
      { method: "GET", uploadData: { data: "mine" }, url },
    ];
    protocols
      .forSession("")
      .registerHttpProtocol("app", (_request, callback) => {
        callback(answers.shift() ?? {});
      });

    for (const _ of [...answers]) {
      await protocols.answer({
        ...get("app://main/"),
        body: Buffer.from("page's").toString("base64"),
        headers: [
          ["x-token", "t"],
          ["content-type", "text/plain"],
        ],
        method: "POST",
      });
    }

    expect(seen).toEqual([
      ["POST", "t", "text/x-app", "mine"],
      ["POST", "t", "text/plain", ""],
      ["GET", "t", "text/plain", ""],
    ]);
  });
});
