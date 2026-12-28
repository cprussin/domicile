import { describe, expect, it, spyOn } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { appDesktop } from "@domicile-desktop/sdk/desktop/app-desktop";
import { FileType } from "@domicile-desktop/sdk/system";
import {
  SERVED_ACCENT,
  styledAppHost,
} from "@domicile-desktop/test-support/recorded-requests";
import { act, within } from "@testing-library/react";
import * as client from "react-dom/client";

import icon from "../icons/files.svg";
import { main } from "./index";

describe(main, () => {
  it("mounts the app at the home, names the window, follows the desktop's look, gives it the app's icon and starts the files service", async () => {
    const { calls, host } = styledAppHost();
    const createRoot = spyOn(client, "createRoot");
    const desktop = appDesktop(host);
    const root = document.createElement("div");
    document.body.append(root);
    await act(async () => {
      await main(root, {
        ...desktop,
        files: {
          ...desktop.files,
          stat: () =>
            Promise.resolve(
              Ok({
                fileType: FileType.Directory,
                modifiedMs: undefined,
                realPath: "/home/me",
                size: 0,
              }),
            ),
        },
      });
    });
    expect(document.title).toBe("Files");
    expect(
      document.head.querySelector('link[rel="icon"]')?.getAttribute("href"),
    ).toBe(icon);
    expect(
      within(root).getByRole("button", { current: "location" }),
    ).toHaveTextContent("Home");
    expect(calls).toContainEqual(
      expect.objectContaining({
        argv: ["domicile-files"],
        call: "spawn",
        stdin: true,
      }),
    );
    expect(document.documentElement.getAttribute("style")).toContain(
      SERVED_ACCENT,
    );
    // Or it answers the keys the next file's tests press.
    act(() => {
      for (const made of createRoot.mock.results) {
        if (made.type === "return") {
          made.value.unmount();
        }
      }
    });
    createRoot.mockRestore();
    root.remove();
  });
});
