import { describe, expect, it } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";

import type { NewTabOptions } from "./new-tab-page";
import { newTabPage } from "./new-tab-page";

const OPTIONS: NewTabOptions = {
  address: "file:///home/me/start.html",
  opens: "launcher",
};

describe("newTabPage", () => {
  it("opens the launcher by default", () => {
    expect(newTabPage(OPTIONS)).toStrictEqual(Ok(undefined));
  });

  it("opens a blank page", () => {
    expect(newTabPage({ ...OPTIONS, opens: "blank page" })).toStrictEqual(
      Ok("about:blank"),
    );
  });

  it("opens the address", () => {
    expect(newTabPage({ ...OPTIONS, opens: "address" })).toStrictEqual(
      Ok("file:///home/me/start.html"),
    );
  });

  it("keeps the launcher until an address is given", () => {
    expect(newTabPage({ address: "", opens: "address" })).toStrictEqual(
      Ok(undefined),
    );
  });

  it.each(["https://example.com/", "http://localhost:8080/", "about:blank"])(
    "opens %s",
    (address) => {
      expect(newTabPage({ address, opens: "address" })).toStrictEqual(
        Ok(address),
      );
    },
  );

  it("refuses an address that is not a URL", () => {
    expect(
      newTabPage({ address: "example.com", opens: "address" }),
    ).toStrictEqual(Err('"example.com" is not an address'));
  });

  it.each([" https://example.com/ ", "https://example.com/\n"])(
    "refuses an address with spaces around it",
    (address) => {
      expect(newTabPage({ address, opens: "address" })).toStrictEqual(
        Err(`${JSON.stringify(address)} has spaces around it`),
      );
    },
  );

  it("refuses an address with another scheme", () => {
    expect(
      newTabPage({ address: "javascript:alert(1)", opens: "address" }),
    ).toStrictEqual(
      Err(
        '"javascript:alert(1)" is not an http:, https:, file: or about: address',
      ),
    );
  });

  it("checks the address only when it opens", () => {
    expect(
      newTabPage({ address: "example.com", opens: "blank page" }),
    ).toStrictEqual(Ok("about:blank"));
  });
});
