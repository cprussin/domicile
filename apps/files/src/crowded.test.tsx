import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { screen } from "@testing-library/react";
import { option, picked, renderApp } from "./fake-app";
import { item } from "./fake-files";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

const COUNT = 5000;
const nameOf = (index: number) => `${index.toString().padStart(4, "0")}.txt`;
const TREE = {
  "/home/me": Array.from({ length: COUNT }, (_, index) => item(nameOf(index))),
};

describe("a folder of thousands", () => {
  it("has only the files in sight on the page, and tells where they are", async () => {
    renderApp(TREE);
    const second = await option(nameOf(1));
    expect(screen.getAllByRole("option").length).toBeLessThan(400);
    expect(second).toHaveAttribute("aria-posinset", "2");
    expect(second).toHaveAttribute("aria-setsize", `${COUNT}`);
  });

  it("takes the keys to files not on the page yet", async () => {
    const { user } = renderApp(TREE);
    await option(nameOf(0));
    await user.keyboard("{End}");
    expect(await option(nameOf(COUNT - 1))).toHaveFocus();
    expect(picked()).toEqual([nameOf(COUNT - 1)]);
    await user.keyboard("{Home}");
    expect(await option(nameOf(0))).toHaveFocus();
  });

  it("names a file anew that the page came to with the keys", async () => {
    const { user } = renderApp(TREE);
    await option(nameOf(0));
    await user.keyboard("{End}{F2}");
    expect(await screen.findByRole("textbox", { name: "Name" })).toHaveValue(
      nameOf(COUNT - 1),
    );
  });
});
