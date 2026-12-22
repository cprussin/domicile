import { describe, expect, it } from "bun:test";
import { RefusedError } from "@domicile-desktop/app-host-client/framed-client";

import { failureOf } from "./trouble";

describe(failureOf, () => {
  it("words what the service names", () => {
    expect(
      failureOf(
        new RefusedError({ trouble: "jammed", type: "refused", why: "jam" }),
        "Can't scan",
      ),
    ).toMatchObject({ detail: "jam", title: "Paper is jammed" });
  });

  it("says what failed for anything else", () => {
    expect(failureOf(new Error("gone"), "Can't scan")).toMatchObject({
      detail: "gone",
      title: "Can't scan",
    });
  });
});
