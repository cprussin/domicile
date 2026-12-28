import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { screen, within } from "@testing-library/react";

import { listed, option, picked, renderApp } from "./fake-app";
import { fakeService, item } from "./fake-files";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

const TREE = {
  "/home/me": [
    item("Pictures", { kind: "folder" }),
    item("lake plan.txt"),
    item("notes.txt"),
  ],
  "/home/me/Pictures": [item("lake.jpg"), item("sea.jpg")],
};

const searchBox = () => screen.getByRole("searchbox", { name: "Search files" });

describe("searching", () => {
  it("finds files in every folder, narrows them, and ends at Escape", async () => {
    const { user } = renderApp(TREE);
    await listed("Pictures", "lake plan.txt", "notes.txt");
    await user.keyboard("{Control>}f{/Control}lake");
    await listed("lake plan.txt", "lake.jpg");
    await screen.findByText("2 results");
    const found = await option("lake.jpg");
    within(found).getByText("lake", { selector: "mark" });
    within(found).getByText("Home › Pictures");
    await user.click(screen.getByRole("button", { name: "Pictures" }));
    await listed("lake.jpg");
    await user.clear(searchBox());
    await listed("lake.jpg", "sea.jpg");
    within(await option("sea.jpg")).getByText("in Pictures");
    await user.type(searchBox(), "{Escape}");
    await listed("Pictures", "lake plan.txt", "notes.txt");
  });

  it("goes on to the finds at Down, and to a find's folder", async () => {
    const { user } = renderApp(TREE);
    await user.type(searchBox(), "sea");
    await listed("sea.jpg");
    await user.type(searchBox(), "{ArrowDown}");
    expect(picked()).toEqual(["sea.jpg"]);
    await user.pointer({
      keys: "[MouseRight]",
      target: await option("sea.jpg"),
    });
    await user.click(
      await screen.findByRole("menuitem", { name: "Show in folder" }),
    );
    await listed("lake.jpg", "sea.jpg");
    expect(picked()).toEqual(["sea.jpg"]);
    expect(searchBox()).toHaveProperty("value", "");
  });

  it("shows the line a word is in, and that there are more", async () => {
    const { user } = renderApp(TREE, {
      service: {
        ...fakeService(TREE),
        search: (_folder, _query, onFound) => {
          onFound([
            { item: item("a"), line: "Bring Coffee", path: "/home/me/a" },
          ]);
          return { cancel: () => undefined, done: Promise.resolve(false) };
        },
      },
    });
    await user.type(searchBox(), "coffee");
    await listed("a");
    const line = within(await option("a")).getByText("Coffee", {
      selector: "mark",
    });
    expect(line.parentElement).toHaveTextContent("Home · Bring Coffee");
    screen.getByText("1+ results");
  });

  it("looks again once a find is renamed", async () => {
    const { user } = renderApp(TREE);
    await user.type(searchBox(), "sea");
    await user.click(await option("sea.jpg"));
    await user.keyboard("{F2}");
    const field = await screen.findByLabelText("Name");
    await user.clear(field);
    await user.type(field, "sea 2.jpg{Enter}");
    await listed("sea 2.jpg");
  });

  it("says when it finds nothing", async () => {
    const { user } = renderApp(TREE);
    await user.type(searchBox(), "zebra");
    await screen.findByText("Nothing found");
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    await listed("Pictures", "lake plan.txt", "notes.txt");
  });
});
