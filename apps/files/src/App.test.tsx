import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { act, screen, waitFor, within } from "@testing-library/react";
import { Sort } from "./entry";
import { listed, option, picked, renderApp } from "./fake-app";
import { fakeFolders, item } from "./fake-files";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

const HOME = "/home/me";

const TREE = {
  [HOME]: [
    item("Pictures", { kind: "folder" }),
    item("notes.txt", { modified_ms: 3, size: 2000 }),
    item("alps.jpg", { modified_ms: 9, size: 1000 }),
    item(".profile"),
  ],
  "/home/me/Pictures": [item("lake.jpg"), item("river.jpg"), item("sea.jpg")],
};

describe("App", () => {
  describe("going places", () => {
    it("lists the home, folders first and hidden items left out", async () => {
      renderApp(TREE);
      await listed("Pictures", "alps.jpg", "notes.txt");
      expect(
        screen.getByRole("button", { current: "location" }),
      ).toHaveTextContent("Home");
    });

    it("starts on the file it is asked to show, which the focus scrolls to", async () => {
      renderApp(TREE, {
        start: {
          folder: "/home/me/Pictures",
          pick: "/home/me/Pictures/sea.jpg",
        },
      });
      await listed("lake.jpg", "river.jpg", "sea.jpg");
      expect(picked()).toEqual(["sea.jpg"]);
      expect(await option("sea.jpg")).toHaveFocus();
    });

    it("opens a folder by a double click, then goes back, forward and up", async () => {
      const { user } = renderApp(TREE);
      await user.dblClick(await option("Pictures"));
      await listed("lake.jpg", "river.jpg", "sea.jpg");
      await user.click(screen.getByRole("button", { name: "Back" }));
      await listed("Pictures", "alps.jpg", "notes.txt");
      await user.click(screen.getByRole("button", { name: "Forward" }));
      await listed("lake.jpg", "river.jpg", "sea.jpg");
      await user.keyboard("{Backspace}");
      await listed("Pictures", "alps.jpg", "notes.txt");
      expect(picked()).toEqual(["Pictures"]);
    });

    it("goes to a user folder from the sidebar, and marks it", async () => {
      const { user } = renderApp(TREE, {
        folders: fakeFolders({
          userFolders: () =>
            Promise.resolve([{ folder: 4, path: "/home/me/Pictures" }]),
        }),
      });
      const places = screen.getByRole("navigation", { name: "Places" });
      const pictures = await within(places).findByRole("button", {
        name: "Pictures",
      });
      await user.click(pictures);
      await listed("lake.jpg", "river.jpg", "sea.jpg");
      expect(pictures).toHaveAttribute("aria-current", "page");
    });

    it("opens the file picked with Enter after a press on a button", async () => {
      const { user } = renderApp(TREE);
      await listed("Pictures", "alps.jpg", "notes.txt");
      await user.click(screen.getByRole("button", { current: "location" }));
      await user.keyboard("{ArrowRight}");
      expect(await option("Pictures")).toHaveFocus();
      await user.keyboard("{Enter}");
      await listed("lake.jpg", "river.jpg", "sea.jpg");
    });

    it("shows Recent newest first, whatever folders are sorted by", async () => {
      const { store, user } = renderApp({
        ...TREE,
        [HOME]: [
          item("a.txt", { modified_ms: Date.now() - 2000 }),
          item("b.txt", { modified_ms: Date.now() - 1000 }),
        ],
      });
      await listed("a.txt", "b.txt");
      await user.click(screen.getByRole("button", { name: "Recent" }));
      await listed("b.txt", "a.txt");
      await user.keyboard("sn");
      await listed("a.txt", "b.txt");
      expect(store.read().sort).toBe(Sort.Name);
    });

    it("says when a folder or the trash is empty", async () => {
      const { user } = renderApp({ ...TREE, [HOME]: [] });
      expect(await screen.findByText("This folder is empty")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Trash" }));
      expect(await screen.findByText("The trash is empty")).toBeVisible();
    });

    it("says why a folder can't be shown", async () => {
      renderApp({});
      expect(
        await screen.findByText("This folder can't be shown"),
      ).toBeVisible();
    });

    it("lists a folder again when it changes", async () => {
      const { drive } = renderApp({ [HOME]: [item("a")] });
      await listed("a");
      await act(async () => {
        await drive.folders.create(`${HOME}/b`);
      });
      await listed("b", "a");
    });
  });

  describe("opening files", () => {
    it("opens a file in its app, and says when nothing could", async () => {
      const { desk, user } = renderApp(TREE);
      await user.dblClick(await option("notes.txt"));
      expect(desk.open).toHaveBeenCalledWith("/home/me/notes.txt", undefined);
      desk.open.mockImplementationOnce(() =>
        Promise.reject(new Error("no app")),
      );
      const logged = spyOnConsoleError().mockImplementation(() => undefined);
      await user.keyboard("{Enter}");
      expect(await screen.findByText("Couldn't open notes.txt")).toBeVisible();
      expect(logged).toHaveBeenCalled();
      logged.mockRestore();
    });
  });

  it("says a broken link's file is gone when it can't open", async () => {
    const { desk, user } = renderApp({
      [HOME]: [item("old", { kind: "broken_link" })],
    });
    desk.open.mockImplementationOnce(() => Promise.reject(new Error("gone")));
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    await user.dblClick(await option("old"));
    expect(await screen.findByText("What it links to is gone.")).toBeVisible();
    logged.mockRestore();
  });

  describe("opening a terminal", () => {
    it("opens one in the folder shown or the one picked, and says when it can't", async () => {
      const { desk, user } = renderApp(TREE);
      const inTerminal = async (target: Element) => {
        await user.pointer({ keys: "[MouseRight]", target });
        await user.click(
          await screen.findByRole("menuitem", { name: "Open in terminal" }),
        );
      };
      await inTerminal(await option("Pictures"));
      expect(desk.openTerminal).toHaveBeenLastCalledWith("/home/me/Pictures");
      desk.openTerminal.mockImplementationOnce(() =>
        Promise.reject(new Error("no terminal")),
      );
      const logged = spyOnConsoleError().mockImplementation(() => undefined);
      await inTerminal(screen.getByRole("listbox", { name: "Files" }));
      expect(desk.openTerminal).toHaveBeenLastCalledWith("/home/me");
      expect(await screen.findByText("Couldn't open a terminal")).toBeVisible();
      logged.mockRestore();
    });
  });

  describe("picking", () => {
    it("picks with the arrows, ranges with Shift, and all with Ctrl+A", async () => {
      const { user } = renderApp(TREE);
      await listed("Pictures", "alps.jpg", "notes.txt");
      await user.keyboard("{ArrowRight}");
      expect(picked()).toEqual(["Pictures"]);
      await user.keyboard("{ArrowRight}");
      expect(picked()).toEqual(["alps.jpg"]);
      expect(await option("alps.jpg")).toHaveFocus();
      await user.keyboard("{Shift>}{ArrowLeft}{/Shift}");
      expect(picked()).toEqual(["Pictures", "alps.jpg"]);
      await user.keyboard("{Control>}a{/Control}");
      expect(picked()).toHaveLength(3);
      await user.keyboard("{Escape}");
      expect(picked()).toEqual([]);
    });

    it("adds one with Ctrl and a range with Shift", async () => {
      const { user } = renderApp(TREE);
      await user.click(await option("Pictures"));
      await user.keyboard("{Control>}");
      await user.click(await option("notes.txt"));
      await user.keyboard("{/Control}");
      expect(picked()).toEqual(["Pictures", "notes.txt"]);
      await user.keyboard("{Shift>}");
      await user.click(await option("alps.jpg"));
      await user.keyboard("{/Shift}");
      expect(picked()).toEqual(["alps.jpg", "notes.txt"]);
    });
  });

  describe("how files are shown", () => {
    it("lists columns, sorts by one pressed, and remembers", async () => {
      const { store, user } = renderApp(TREE);
      await listed("Pictures", "alps.jpg", "notes.txt");
      await user.click(screen.getByRole("button", { name: "List" }));
      expect(await option("notes.txt")).toHaveTextContent("2 kB");
      await user.click(screen.getByRole("button", { name: "Size" }));
      await listed("Pictures", "notes.txt", "alps.jpg");
      expect(store.read()).toEqual({
        hidden: false,
        preview: true,
        sort: 2,
        view: 1,
      });
    });

    it("shows hidden items with Ctrl+H", async () => {
      const { user } = renderApp(TREE);
      await listed("Pictures", "alps.jpg", "notes.txt");
      await user.keyboard("{Control>}h{/Control}");
      await listed("Pictures", ".profile", "alps.jpg", "notes.txt");
    });
  });
});

describe("the preview", () => {
  const preview = () =>
    within(screen.getByRole("complementary", { name: "Preview" }));

  it("tells what the folder is, then what the pick is", async () => {
    const { user } = renderApp(TREE, {
      contents: { "/home/me/notes.txt": "buy milk" },
    });
    await listed("Pictures", "alps.jpg", "notes.txt");
    expect(preview().getByText("3 items")).toBeInTheDocument();
    await user.click(await option("notes.txt"));
    expect(await preview().findByText("buy milk")).toBeInTheDocument();
    expect(preview().getByText("TXT document, 2 kB")).toBeInTheDocument();
    expect(preview().getByText("Home")).toBeInTheDocument();
  });

  it("counts many picks and adds up their sizes", async () => {
    const { user } = renderApp(TREE);
    await user.click(await option("alps.jpg"));
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(preview().getByText("2 items")).toBeInTheDocument();
    expect(preview().getByText("3 kB")).toBeInTheDocument();
  });

  it("opens a file in its usual app, or in another", async () => {
    const { desk, user } = renderApp(TREE, {
      service: {
        openers: () =>
          Promise.resolve({
            apps: [
              { id: "editor.desktop", name: "Editor" },
              { id: "notes.desktop", name: "Notes" },
            ],
            known: true,
          }),
      },
    });
    await user.click(await option("notes.txt"));
    await user.click(
      await preview().findByRole("button", { name: "Open in Editor" }),
    );
    await user.click(preview().getByRole("button", { name: "Other apps" }));
    await user.click(await screen.findByRole("menuitem", { name: "Notes" }));
    expect(desk.open.mock.calls).toEqual([
      ["/home/me/notes.txt", "editor.desktop"],
      ["/home/me/notes.txt", "notes.desktop"],
    ]);
  });

  it("offers every app for a file none is for", async () => {
    const { user } = renderApp(TREE, {
      service: {
        openers: () =>
          Promise.resolve({
            apps: [{ id: "editor.desktop", name: "Editor" }],
            known: false,
          }),
      },
    });
    await user.click(await option("notes.txt"));
    await user.click(
      await preview().findByRole("button", { name: "Open with" }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Editor" }),
    ).toBeInTheDocument();
  });

  it("goes away for good at its button", async () => {
    const { store, user } = renderApp(TREE);
    await listed("Pictures", "alps.jpg", "notes.txt");
    await user.click(screen.getByRole("button", { name: "Preview" }));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(store.read().preview).toBe(false);
  });

  it("shows a file large at Space, and goes on at the arrows", async () => {
    const { user } = renderApp(TREE, {
      contents: { "/home/me/notes.txt": "buy milk" },
    });
    await user.click(await option("alps.jpg"));
    await user.keyboard(" ");
    const large = within(
      await screen.findByRole("dialog", { name: "alps.jpg" }),
    );
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toContainElement(
        document.activeElement as HTMLElement,
      );
    });
    await user.keyboard("{ArrowRight}");
    expect(await large.findByText("buy milk")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "notes.txt" })).toBeVisible();
    await user.keyboard(" ");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(picked()).toEqual(["notes.txt"]);
    await waitFor(async () => {
      expect(await option("notes.txt")).toHaveFocus();
    });
  });

  it("shows none large once the folder shown so is opened", async () => {
    const { user } = renderApp(TREE);
    await user.click(await option("Pictures"));
    await user.keyboard(" ");
    const large = within(
      await screen.findByRole("dialog", { name: "Pictures" }),
    );
    await user.click(large.getByRole("button", { name: "Open folder" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await option("notes.txt"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
