import { describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LoadURLOptions } from "./load-options.ts";
import { loadOptionsFor } from "./load-options.ts";

const PAGE = "https://notes.test/";

/** The `load` that `loadOptionsFor` gives, throwing why the load fails. */
const loaded = (
  url: string,
  options: LoadURLOptions,
  leftOut: (why: string) => void = () => undefined,
) =>
  loadOptionsFor(url, options, leftOut).match({
    Err: (why) => {
      throw why;
    },
    Ok: ({ load }) => load,
  });

const inBase64 = (text: string) => Buffer.from(text).toString("base64");

/** Runs `use` with a file holding `text`, last changed at second 1000. */
const withFile = (text: string, use: (filePath: string) => void) => {
  const directory = mkdtempSync(join(tmpdir(), "load-options-"));
  try {
    const filePath = join(directory, "upload.txt");
    writeFileSync(filePath, text);
    utimesSync(filePath, 1000, 1000);
    use(filePath);
  } finally {
    rmSync(directory, { recursive: true });
  }
};

describe(loadOptionsFor, () => {
  it("fails for what is no address, as Electron's load does", () => {
    for (const url of ["/?ts=1", "", "notes"]) {
      expect(() => loaded(url, {})).toThrow(
        expect.objectContaining({
          code: "ERR_INVALID_URL",
          errno: -300,
          message: "ERR_INVALID_URL (-300) loading ''",
          url: "",
        }),
      );
    }
  });

  it("is nothing for options that change no load", () => {
    expect(loaded(PAGE, {})).toBeUndefined();
    expect(loaded(PAGE, { userAgent: "Notes/1" })).toBeUndefined();
    expect(loaded(PAGE, { extraHeaders: "\n" })).toBeUndefined();
    expect(
      loaded(PAGE, {
        baseURLForDataURL: null,
        extraHeaders: null,
        httpReferrer: null,
        postData: null,
      }),
    ).toBeUndefined();
  });

  it("takes a referrer as an address or with its policy", () => {
    expect(loaded(PAGE, { httpReferrer: "https://a.test/b" })).toEqual({
      referrer: { policy: "default", url: "https://a.test/b" },
    });
    expect(
      loaded(PAGE, {
        httpReferrer: { policy: "unsafe-url", url: "https://a.test/b" },
      }),
    ).toEqual({ referrer: { policy: "unsafe-url", url: "https://a.test/b" } });
  });

  it("sends no referrer for one that isn't an address or a policy, as Electron", () => {
    expect(loaded(PAGE, { httpReferrer: "notes" })).toBeUndefined();
    expect(
      loaded(PAGE, {
        httpReferrer: { policy: "loud", url: "https://a.test/b" },
      }),
    ).toBeUndefined();
  });

  it("says what it leaves out, and nothing of its text, as headers hold secrets", () => {
    const said: string[] = [];
    const say = (why: string) => said.push(why);

    loaded(
      PAGE,
      {
        baseURLForDataURL: "https://a.test/",
        extraHeaders: "Authorization hunter2\n\npragma: no-cache",
        httpReferrer: "notes",
      },
      say,
    );
    loaded(
      "data:text/html,<p>",
      {
        baseURLForDataURL: "dir/",
        httpReferrer: { policy: "loud", url: "https://a.test/" },
      },
      say,
    );

    expect(said).toEqual([
      "httpReferrer, which is no address",
      "extraHeaders lines that are no header",
      "baseURLForDataURL, as the page is no data: URL",
      "httpReferrer, whose policy is none Electron has",
      "baseURLForDataURL, which is no address",
    ]);
  });

  it("says nothing of an empty option, which asks for nothing", () => {
    const said: string[] = [];

    expect(
      loaded(
        PAGE,
        {
          baseURLForDataURL: "",
          extraHeaders: "",
          httpReferrer: { policy: "strict-origin", url: "" },
        },
        (why) => said.push(why),
      ),
    ).toBeUndefined();
    expect(said).toEqual([]);
  });

  it("splits extra headers by line, leaving out what is no header, as Chromium", () => {
    expect(
      loaded(PAGE, {
        extraHeaders:
          "pragma: no-cache\r\nX-At: 1:2\nno colon\nbad name: x\nX-Space : x\n: none\nX-Nul: \0\nX-Empty:\n",
      }),
    ).toEqual({
      headers: [
        ["pragma", "no-cache"],
        ["X-At", "1:2"],
        ["X-Empty", ""],
      ],
    });
  });

  it("joins the bytes and the files of a post, reading only the range asked", () => {
    withFile("0123456789", (filePath) => {
      expect(
        loaded(PAGE, {
          extraHeaders: "content-type: text/plain",
          postData: [
            { bytes: Buffer.from("a="), type: "rawData" },
            {
              filePath,
              length: 3,
              modificationTime: 1000,
              offset: 2,
              type: "file",
            },
            { filePath, length: -1, offset: 8, type: "file" },
            { filePath, type: "file" },
          ],
        }),
      ).toEqual({
        headers: [["content-type", "text/plain"]],
        post_data: inBase64("a=234890123456789"),
      });
    });
  });

  it("posts an empty body for an empty post", () => {
    expect(loaded(PAGE, { postData: [] })).toEqual({ post_data: "" });
  });

  it("fails the load for a file the app can't read, or that changed", () => {
    const post = (file: { filePath: string; modificationTime?: number }) =>
      loaded(PAGE, { postData: [{ type: "file", ...file }] });

    expect(() => post({ filePath: "/no/such/file" })).toThrow(
      "ERR_FILE_NOT_FOUND (-6) loading 'https://notes.test/'",
    );
    expect(() => post({ filePath: tmpdir() })).toThrow(
      "ERR_FAILED (-2) loading 'https://notes.test/'",
    );
    withFile("text", (filePath) => {
      expect(() => post({ filePath, modificationTime: 999 })).toThrow(
        "ERR_UPLOAD_FILE_CHANGED (-14) loading 'https://notes.test/'",
      );
    });
  });

  it("throws for post data of a kind Electron doesn't take", () => {
    expect(() =>
      loaded(PAGE, {
        postData: [
          { type: "blob" } as unknown as { type: "file"; filePath: string },
        ],
      }),
    ).toThrow(expect.objectContaining({ name: "TypeError" }));
  });

  it("gives a data: page its base address, and no other page one", () => {
    const options = { baseURLForDataURL: "https://a.test/dir/" };
    expect(loaded("data:text/html,<p>", options)).toEqual({
      base_url_for_data_url: "https://a.test/dir/",
    });
    expect(loaded(PAGE, options)).toBeUndefined();
    expect(loaded("data:text/html,<p>", { baseURLForDataURL: "dir/" })).toEqual(
      undefined,
    );
  });

  it("loads a data: page with a base by GET, as Electron", () => {
    expect(
      loaded("data:text/html,<p>", {
        baseURLForDataURL: "https://a.test/",
        postData: [],
      }),
    ).toEqual({ base_url_for_data_url: "https://a.test/" });
  });
});
