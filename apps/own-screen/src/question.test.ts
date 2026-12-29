import { describe, expect, it } from "bun:test";

import { questionSchema } from "./question";

const asked = {
  everyday: ["sound"],
  firstUse: true,
  id: 1,
  name: "Harbor",
  permissions: [{ permission: "screen", reason: "For the Record button" }],
  shell: "harbor-shell@1.4.2",
  starting: false,
};

describe("questionSchema", () => {
  it("takes what the browser asks", () => {
    expect(questionSchema.parse(asked)).toEqual({
      ...asked,
      everyday: ["sound"],
      permissions: [{ permission: "screen", reason: "For the Record button" }],
    });
  });

  it("reads the one website a permission is for", () => {
    expect(
      questionSchema.parse({
        ...asked,
        permissions: [
          { permission: "signed-in-pages https://mail.google.com" },
        ],
      }).permissions,
    ).toEqual([
      {
        permission: "signed-in-pages",
        reason: undefined,
        site: "https://mail.google.com",
      },
    ]);
  });

  it("refuses a permission the page has no words for", () => {
    expect(() =>
      questionSchema.parse({
        ...asked,
        permissions: [{ permission: "fly" }],
      }),
    ).toThrow("no permission this page can ask for");
  });

  it("refuses an everyday permission the page has no words for", () => {
    expect(() => questionSchema.parse({ ...asked, everyday: ["fly"] })).toThrow(
      "no permission this page can ask for",
    );
  });

  it("shortens a name the buttons can't fit", () => {
    expect(questionSchema.parse({ ...asked, name: "a".repeat(100) }).name).toBe(
      `${"a".repeat(24)}…`,
    );
  });

  it("names a project without its scheme", () => {
    expect(
      questionSchema.parse({
        ...asked,
        publisher: { repository: "https://github.com/harborline/harbor-shell" },
      }).publisher,
    ).toEqual({ repository: "github.com/harborline/harbor-shell" });
  });

  it("drops what the shell hid in its words", () => {
    const { name, permissions } = questionSchema.parse({
      ...asked,
      name: "Har\u202Ebor\u200B",
      permissions: [
        { permission: "screen", reason: "For\n\nthe\u2028Record button" },
      ],
    });
    expect(name).toBe("Harbor");
    expect(permissions[0]?.reason).toBe("For the Record button");
  });
});
