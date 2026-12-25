import { describe, expect, it } from "bun:test";

import { attestationsOf, UncheckedError } from "./npm-attestations";

const answering = (response: Response) => {
  const asked: string[] = [];
  return {
    asked,
    fetcher: (url: string): Promise<Response> => {
      asked.push(url);
      return Promise.resolve(response);
    },
  };
};

const OAK = { name: "@oak/shell", version: "1.0.0" };

describe("npm's records of a package", () => {
  it("are what npm answers", async () => {
    const { asked, fetcher } = answering(Response.json({ attestations: [] }));
    expect(await attestationsOf(OAK, fetcher)).toEqual({ attestations: [] });
    expect(asked).toEqual([
      "https://registry.npmjs.org/-/npm/v1/attestations/@oak%2fshell@1.0.0",
    ]);
  });

  it("are none for a package npm has none of", async () => {
    const { fetcher } = answering(new Response("{}", { status: 404 }));
    expect(await attestationsOf(OAK, fetcher)).toBeUndefined();
  });

  it("aren't taken for none when npm fails", () => {
    const { fetcher } = answering(new Response("", { status: 503 }));
    return expect(attestationsOf(OAK, fetcher)).rejects.toThrow(
      "can't check who published @oak/shell 1.0.0: npm answered 503",
    );
  });

  it("say why npm can't be reached", () =>
    expect(
      attestationsOf(OAK, () => Promise.reject(new Error("no network"))),
    ).rejects.toThrow(
      "can't check who published @oak/shell 1.0.0: npm can't be reached",
    ));

  it("aren't an answer that stops halfway, or a network's sign-in page", async () => {
    const stalled = new ReadableStream({
      start: (body) => {
        body.error(new DOMException("timed out", "TimeoutError"));
      },
    });
    for (const body of [stalled, "<html>Sign in</html>"]) {
      const { fetcher } = answering(new Response(body));
      await expect(attestationsOf(OAK, fetcher)).rejects.toThrow(
        new UncheckedError(
          "domicile-builder: can't check who published @oak/shell 1.0.0: npm's answer can't be read. Try again later.",
        ),
      );
    }
  });
});
