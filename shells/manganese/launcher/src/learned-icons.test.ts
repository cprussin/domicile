import { beforeEach, describe, expect, it } from "bun:test";

import { learnedIcons, learnIcon } from "./learned-icons";

const ICONS_KEY = "bookmark-icons:v2";

beforeEach(() => {
  globalThis.localStorage.clear();
});

describe("the icons learned from bookmarks' own pages", () => {
  it("are none on a machine that has seen no page", () => {
    expect(learnedIcons()).toStrictEqual({});
  });

  it("are each bookmark's last learned icon", () => {
    learnIcon("https://cal.example", "data:image/png;base64,cal_30");
    learnIcon("https://mail.example", "data:image/png;base64,mail");
    learnIcon("https://cal.example", "data:image/png;base64,cal_31");

    expect(learnedIcons()).toStrictEqual({
      "https://cal.example": "data:image/png;base64,cal_31",
      "https://mail.example": "data:image/png;base64,mail",
    });
  });

  it("ignore a value that is not icons", () => {
    globalThis.localStorage.setItem(ICONS_KEY, '["a"]');
    expect(learnedIcons()).toStrictEqual({});
    globalThis.localStorage.setItem(ICONS_KEY, "not json");
    expect(learnedIcons()).toStrictEqual({});
  });
});
