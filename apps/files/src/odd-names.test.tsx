import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { settled } from "@domicile-desktop/app-host-client/fake";
import { act, screen } from "@testing-library/react";
import { listed, option, renderApp } from "./fake-app";
import { item } from "./fake-files";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

describe("odd names", () => {
  it("stay as they are when the field for a new one is left", async () => {
    const names = [" spaced ", "two\nlines"];
    const { user } = renderApp({ "/home/me": names.map((name) => item(name)) });
    await listed(...names);
    for (const name of names) {
      const file = screen
        .getAllByRole("option")
        .find((each) => each.getAttribute("aria-label") === name);
      await user.click(file ?? document.body);
      await user.keyboard("{F2}");
      await screen.findByRole("textbox", { name: "Name" });
      await user.keyboard("{Enter}");
      expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
      await act(settled);
      expect(screen.queryByText(/^Renamed/)).toBeNull();
    }
  });

  it("show what would turn their ending around", async () => {
    renderApp({ "/home/me": [item("evil\u202Egpj.exe")] });
    await listed("evil\u202Egpj.exe");
    expect(await option("evil\u202Egpj.exe")).toHaveTextContent(
      "evil\uFFFDgpj.exe",
    );
  });
});
