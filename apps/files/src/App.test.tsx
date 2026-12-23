import { describe, expect, it, setDefaultTimeout } from "bun:test";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { act, screen, waitFor, within } from "@testing-library/react";
import { renderApp } from "./fake-app";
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

const options = () =>
  screen
    .queryAllByRole("option")
    .map((each) => each.getAttribute("aria-label"));

const option = (name: string) => screen.findByRole("option", { name });

const picked = () =>
  screen
    .queryAllByRole("option", { selected: true })
    .map((each) => each.getAttribute("aria-label"));

const listed = async (...names: string[]) => {
  await waitFor(() => {
    expect(options()).toEqual(names);
  });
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
      const heard: (() => void)[] = [];
      const tree: Record<string, ReturnType<typeof item>[]> = {
        [HOME]: [item("a")],
      };
      renderApp(tree, {
        folders: fakeFolders({
          watch: (_path, changed) => {
            heard.push(changed);
            return () => undefined;
          },
        }),
      });
      await listed("a");
      tree[HOME] = [item("a"), item("b")];
      act(() => {
        heard[0]?.();
      });
      await listed("a", "b");
    });
  });

  describe("opening files", () => {
    it("opens a file in its app, and says when nothing could", async () => {
      const { desk, user } = renderApp(TREE);
      await user.dblClick(await option("notes.txt"));
      expect(desk.open).toHaveBeenCalledWith("/home/me/notes.txt");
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
      expect(store.read()).toEqual({ hidden: false, sort: 2, view: 1 });
    });

    it("shows hidden items with Ctrl+H", async () => {
      const { user } = renderApp(TREE);
      await listed("Pictures", "alps.jpg", "notes.txt");
      await user.keyboard("{Control>}h{/Control}");
      await listed("Pictures", ".profile", "alps.jpg", "notes.txt");
    });
  });
});
