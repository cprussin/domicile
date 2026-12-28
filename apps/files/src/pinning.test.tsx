import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { UserFolder } from "@domicile-desktop/sdk-component-library/user-folders";
import { act, screen, waitFor, within } from "@testing-library/react";

import { drag, dragPin } from "./drag.fixture";
import { listed, option, options, renderApp } from "./fake-app";
import { fakeFolders, item } from "./fake-files";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

const HOME = "/home/me";

const TREE = {
  [HOME]: [
    item("Alps", { kind: "folder" }),
    item("Boats", { kind: "folder" }),
    item("Trash", { kind: "folder" }),
    item("notes.txt"),
  ],
  "/home/me/Alps": [item("lake.jpg")],
};

const rendered = async (over: Parameters<typeof renderApp>[1] = {}) => {
  const app = renderApp(TREE, over);
  await listed("Alps", "Boats", "Trash", "notes.txt");
  return app;
};

type User = Awaited<ReturnType<typeof rendered>>["user"];

const places = () =>
  within(screen.getByRole("navigation", { name: "Places" }))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);

const place = (name: string) =>
  within(screen.getByRole("navigation", { name: "Places" })).getByRole(
    "button",
    { name },
  );

const inMenu = async (user: User, target: Element, choice: string) => {
  await user.pointer({ keys: "[MouseRight]", target });
  await user.click(await screen.findByRole("menuitem", { name: choice }));
};

const pin = async (user: User, name: string) => {
  await inMenu(user, await option(name), "Pin to sidebar");
};

describe("pinned folders", () => {
  it("pins one, goes to it, and unpins it", async () => {
    const { pins, user } = await rendered();
    await pin(user, "Alps");
    expect(places()).toEqual(["Recent", "Home", "Alps", "Trash"]);
    expect(pins.read()).toEqual(["/home/me/Alps"]);
    await user.click(place("Alps"));
    await listed("lake.jpg");
    expect(place("Alps")).toHaveAttribute("aria-current", "page");
    await inMenu(user, place("Alps"), "Unpin from sidebar");
    await waitFor(() => {
      expect(places()).toEqual(["Recent", "Home", "Trash"]);
    });
    expect(pins.read()).toEqual([]);
  });

  it("unpins one from the files, and never pins a file", async () => {
    const { user } = await rendered();
    await pin(user, "Trash");
    expect(places()).toEqual(["Recent", "Home", "Trash", "Trash"]);
    await inMenu(user, await option("Trash"), "Unpin from sidebar");
    expect(places()).toEqual(["Recent", "Home", "Trash"]);
    await user.pointer({
      keys: "[MouseRight]",
      target: await option("notes.txt"),
    });
    await screen.findByRole("menuitem", { name: "Copy path" });
    expect(screen.queryByRole("menuitem", { name: "Pin to sidebar" })).toBe(
      null,
    );
  });

  it("does not pin what the sidebar has already", async () => {
    const { user } = await rendered({
      folders: fakeFolders({
        userFolders: () =>
          Promise.resolve([
            { folder: UserFolder.Documents, path: "/home/me/Alps" },
          ]),
      }),
    });
    await waitFor(() => {
      expect(places()).toContain("Alps");
    });
    await user.pointer({ keys: "[MouseRight]", target: await option("Alps") });
    await screen.findByRole("menuitem", { name: "Copy path" });
    expect(screen.queryByRole("menuitem", { name: "Pin to sidebar" })).toBe(
      null,
    );
  });

  it("puts them in order by dragging, or from their menu", async () => {
    const { pins, user } = await rendered();
    await pin(user, "Alps");
    await pin(user, "Boats");
    dragPin(place("Alps"), place("Boats"));
    expect(places()).toEqual(["Recent", "Home", "Boats", "Alps", "Trash"]);
    expect(pins.read()).toEqual(["/home/me/Boats", "/home/me/Alps"]);
    await inMenu(user, place("Alps"), "Move up");
    expect(places()).toEqual(["Recent", "Home", "Alps", "Boats", "Trash"]);
    await inMenu(user, place("Alps"), "Move down");
    expect(places()).toEqual(["Recent", "Home", "Boats", "Alps", "Trash"]);
  });

  it("takes files dropped on one", async () => {
    const { drive, user } = await rendered();
    await pin(user, "Alps");
    drag(await option("notes.txt"), place("Alps"));
    await waitFor(() => {
      expect(options()).toEqual(["Alps", "Boats", "Trash"]);
    });
    const { items } = await drive.service.list("/home/me/Alps");
    expect(items.map(({ name }) => name)).toEqual(["lake.jpg", "notes.txt"]);
  });

  it("hears of those pinned in another window", async () => {
    const { pins } = await rendered();
    pins.write(["/home/me/Boats"]);
    act(() => {
      window.dispatchEvent(new Event("storage"));
    });
    expect(places()).toEqual(["Recent", "Home", "Boats", "Trash"]);
  });
});
