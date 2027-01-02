import { describe, expect, it } from "bun:test";

import { isSharing, withSharing } from "./electron-apps";

const CODE = {
  can_run: true,
  ids: ["code.desktop", "code-url-handler.desktop"],
  name: "Code",
};
const CHATGPT = { can_run: false, ids: ["chatgpt.desktop"], name: "ChatGPT" };

describe(isSharing, () => {
  it("is so for every app that can run there", () => {
    expect(isSharing(CODE, { apps: [], except: [] })).toBe(true);
    expect(isSharing(CHATGPT, { apps: [], except: [] })).toBe(false);
  });

  it("leaves out an app excepted by any of its entries", () => {
    expect(isSharing(CODE, { apps: [], except: ["code-url-handler"] })).toBe(
      false,
    );
  });

  it("is so for an app the config lists, though it isn't known to run", () => {
    expect(isSharing(CHATGPT, { apps: ["chatgpt"], except: [] })).toBe(true);
  });
});

describe(withSharing, () => {
  it("excepts an app by its first entry, and unlists it", () => {
    expect(
      withSharing(
        CODE,
        { apps: ["code", "slack.desktop"], except: ["a.desktop"] },
        false,
      ),
    ).toEqual({
      apps: ["slack.desktop"],
      except: ["a.desktop", "code.desktop"],
    });
  });

  it("ends every exception an app has", () => {
    expect(
      withSharing(
        CODE,
        { apps: [], except: ["code.desktop", "code-url-handler"] },
        true,
      ),
    ).toBeUndefined();
  });

  it("lists an app that isn't known to run, and unlists it again", () => {
    const listed = withSharing(CHATGPT, { apps: [], except: [] }, true);
    expect(listed).toEqual({ apps: ["chatgpt.desktop"] });
    expect(
      withSharing(CHATGPT, { apps: ["chatgpt.desktop"], except: [] }, false),
    ).toBeUndefined();
  });
});
