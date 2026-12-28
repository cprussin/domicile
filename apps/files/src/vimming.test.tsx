import { describe, expect, it, setDefaultTimeout, spyOn } from "bun:test";
import { UserFolder } from "@domicile-desktop/sdk-component-library/user-folders";
import { screen, waitFor, within } from "@testing-library/react";

import type { Sort } from "./entry";
import { listed, option, options, picked, renderApp } from "./fake-app";
import { fakeFolders, item } from "./fake-files";
import type { Look } from "./store";
import { DEFAULT_LOOK, View } from "./store";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

const HOME = "/home/me";
const ALPS = `${HOME}/Alps`;

const TREE = {
  [ALPS]: [item("peak.jpg"), item("lake.jpg")],
  [HOME]: [
    item("Alps", { kind: "folder" }),
    item("a1.txt"),
    item("a2.txt"),
    item("b.jpg"),
    item("c.jpg"),
    item("notes.md"),
  ],
};

const ALL = ["Alps", "a1.txt", "a2.txt", "b.jpg", "c.jpg", "notes.md"];

/**
 * The app with its files in a list. The page lays nothing out here, so in a
 * grid all are beside each other.
 */
const rendered = async (view = View.List) => {
  const app = renderApp(TREE, { look: { ...DEFAULT_LOOK, view } });
  await listed(...ALL);
  return {
    ...app,
    names: async (folder: string) =>
      (await app.drive.service.list(folder)).items.map(({ name }) => name),
    type: (keys: string) => app.user.keyboard(keys),
  };
};

const line = () => screen.getByRole("textbox", { name: /Command|Find/u });

describe("vim-style keys", () => {
  describe("moving", () => {
    it("goes by counts, to ends, by letters and in and out of folders", async () => {
      const { desk, type } = await rendered();
      await type("j");
      expect(picked()).toEqual(["Alps"]);
      await type("3j");
      expect(picked()).toEqual(["b.jpg"]);
      expect(await option("b.jpg")).toHaveFocus();
      await type("G");
      expect(picked()).toEqual(["notes.md"]);
      await type("gg");
      expect(picked()).toEqual(["Alps"]);
      await type("2fa");
      expect(picked()).toEqual(["a2.txt"]);
      await type(",");
      expect(picked()).toEqual(["a1.txt"]);
      await type("l");
      expect(desk.open).toHaveBeenCalledWith("/home/me/a1.txt", undefined);
      await type("ggl");
      await listed("lake.jpg", "peak.jpg");
      await type("h");
      await listed(...ALL);
      expect(picked()).toEqual(["Alps"]);
    });

    it("goes sideways in a grid", async () => {
      const { type } = await rendered(View.Grid);
      await type("ll");
      expect(picked()).toEqual(["a1.txt"]);
      await type("$");
      expect(picked()).toEqual(["notes.md"]);
      await type("2h");
      expect(picked()).toEqual(["b.jpg"]);
    });

    it("goes back to a mark, and says when there is none", async () => {
      const { type } = await rendered();
      await type("3jma");
      await screen.findByText("Marked a");
      await type("gg");
      await type("l");
      await listed("lake.jpg", "peak.jpg");
      await type("'");
      expect(await screen.findByText("a2.txt")).toBeVisible();
      await type("a");
      await listed(...ALL);
      expect(picked()).toEqual(["a2.txt"]);
      await type("'b");
      await screen.findByText("Nothing is marked b");
    });

    it("goes to the user's folders, back and forward", async () => {
      const { type } = await (async () => {
        const app = renderApp(TREE, {
          folders: fakeFolders({
            userFolders: () =>
              Promise.resolve([{ folder: UserFolder.Downloads, path: ALPS }]),
          }),
        });
        await screen.findByRole("button", { name: "Alps" });
        return { type: (keys: string) => app.user.keyboard(keys) };
      })();
      await type("gd");
      await listed("lake.jpg", "peak.jpg");
      await type("{Control>}o{/Control}");
      await listed(...ALL);
      await type("{Control>}i{/Control}");
      await listed("lake.jpg", "peak.jpg");
      await type("gt");
      await screen.findByText("The trash is empty");
      await type("gh");
      await listed(...ALL);
    });

    it("shows what the keys so far can go on to be, until Escape", async () => {
      const { type } = await rendered();
      await type("jg");
      expect(screen.getByText("First file")).toBeInTheDocument();
      await type("{Escape}");
      expect(screen.queryByText("First file")).toBeNull();
      expect(picked()).toEqual(["Alps"]);
      await type("j");
      expect(picked()).toEqual(["a1.txt"]);
    });
  });

  describe("picking", () => {
    it("picks a range, from either end, and picks it again", async () => {
      const { type } = await rendered();
      await type("3jv2j");
      expect(picked()).toEqual(["a2.txt", "b.jpg", "c.jpg"]);
      await type("ok");
      expect(picked()).toEqual(["a1.txt", "a2.txt", "b.jpg", "c.jpg"]);
      await type("{Escape}");
      expect(picked()).toEqual(["a1.txt"]);
      await type("gv");
      expect(picked()).toEqual(["a1.txt", "a2.txt", "b.jpg", "c.jpg"]);
    });

    it("picks one by one, with the ring on the file it is at", async () => {
      const { type } = await rendered();
      await type("2jtjt");
      expect(picked()).toEqual(["a1.txt", "b.jpg"]);
      expect(await option("c.jpg")).toHaveFocus();
      await type("yy");
      await screen.findByText("2 items copied");
      await type("{Escape}j");
      expect(picked()).toEqual(["a2.txt"]);
    });
  });

  describe("changing", () => {
    it("copies files with a count, and pastes them in another folder", async () => {
      const { desk, names, type } = await rendered();
      await type("2j2yy");
      await screen.findByText("2 items copied");
      expect(desk.copyText).toHaveBeenCalledWith(
        "/home/me/a1.txt\n/home/me/a2.txt",
      );
      await type("ggP");
      await waitFor(async () => {
        expect(await names(ALPS)).toEqual([
          "peak.jpg",
          "lake.jpg",
          "a1.txt",
          "a2.txt",
        ]);
      });
      expect(await names(HOME)).toContain("a1.txt");
    });

    it("cuts as far as a motion goes, and pastes once", async () => {
      const { type } = await rendered();
      await type("3jdG");
      await screen.findByText("4 items cut");
      await type("ggl");
      await listed("lake.jpg", "peak.jpg");
      await type("p");
      await listed(
        "a2.txt",
        "b.jpg",
        "c.jpg",
        "lake.jpg",
        "notes.md",
        "peak.jpg",
      );
      await type("p");
      await screen.findByText("Nothing to paste");
    });

    it("trashes, goes on to the next, does it again, and undoes and redoes both", async () => {
      const { type } = await rendered();
      await type("2jD");
      await listed("Alps", "a2.txt", "b.jpg", "c.jpg", "notes.md");
      await waitFor(async () => {
        expect(await option("a2.txt")).toHaveFocus();
      });
      await type(".");
      await listed("Alps", "b.jpg", "c.jpg", "notes.md");
      await type("2u");
      await waitFor(() => {
        expect(options()).toHaveLength(6);
      });
      await type("2{Control>}r{/Control}");
      await listed("Alps", "b.jpg", "c.jpg", "notes.md");
    });

    it("renames from the end or the start of the name", async () => {
      const { type } = await rendered();
      await type("2ja");
      await type("0{Enter}");
      await listed("Alps", "a2.txt", "a10.txt", "b.jpg", "c.jpg", "notes.md");
      await type("i");
      await type("z{Enter}");
      await listed("Alps", "a2.txt", "b.jpg", "c.jpg", "notes.md", "za10.txt");
    });
  });

  describe("finding", () => {
    it("goes to a find as it is typed, then to the next, or back where it was", async () => {
      const { type } = await rendered();
      await type("2j/jp");
      expect(picked()).toEqual(["b.jpg"]);
      expect(screen.getByText("2 found")).toBeInTheDocument();
      await type("{Enter}n");
      expect(picked()).toEqual(["c.jpg"]);
      await type("n");
      expect(picked()).toEqual(["b.jpg"]);
      await type("/no{Escape}");
      expect(picked()).toEqual(["b.jpg"]);
      expect(await option("b.jpg")).toHaveFocus();
      await type("/zebra{Enter}");
      await screen.findByText("No name has zebra");
    });

    it("goes to the search box, to search everywhere", async () => {
      const { type } = await rendered();
      await type("gspeak");
      expect(screen.getByRole("searchbox")).toHaveFocus();
      await listed("peak.jpg");
    });

    it("shows a find as it is typed", async () => {
      const { type } = await rendered();
      const scrolled = spyOn(await option("notes.md"), "scrollIntoView");
      await type("/notes");
      expect(scrolled).toHaveBeenCalled();
    });
  });

  describe("the command line", () => {
    it("goes to a folder, completing its name", async () => {
      const { type } = await rendered();
      await type(":cd a");
      await screen.findByText("cd Alps/");
      await type("{Tab}{Enter}");
      await listed("lake.jpg", "peak.jpg");
      await type(":cd nowhere{Enter}");
      await screen.findByText("There's no folder nowhere");
    });

    it("renames many by a pattern, undone as one", async () => {
      const { type } = await rendered();
      await type(String.raw`:%s/\.jpg$/.jpeg/{Enter}`);
      await listed("Alps", "a1.txt", "a2.txt", "b.jpeg", "c.jpeg", "notes.md");
      await screen.findByText("2 items renamed");
      await type("u");
      await listed(...ALL);
    });

    it("picks by name, and moves what is picked", async () => {
      const { type } = await rendered();
      await type(":pick *.jpg{Enter}");
      expect(picked()).toEqual(["b.jpg", "c.jpg"]);
      await type(":mv Alps{Enter}");
      await listed("Alps", "a1.txt", "a2.txt", "notes.md");
    });

    it("sorts, shows, makes a folder, and says what it can't do", async () => {
      const { store, type } = await rendered();
      await type(":set grid{Enter}:sort kind{Enter}");
      const look: Look = { ...DEFAULT_LOOK, sort: 3 satisfies Sort };
      expect(store.read()).toEqual(look);
      await type(":mkdir Zoo{Enter}");
      await waitFor(() => {
        expect(options()).toContain("Zoo");
      });
      await type(":frob{Enter}");
      await screen.findByText("There's no command called frob");
    });

    it("goes back through the lines typed before, and leaves on Escape", async () => {
      const { desk, type } = await rendered();
      await type(":2{Enter}");
      expect(picked()).toEqual(["a1.txt"]);
      await type(":{ArrowUp}");
      expect(line()).toHaveValue("2");
      await type("{Escape}");
      expect(screen.queryByRole("textbox", { name: "Command" })).toBeNull();
      await type(":q{Enter}");
      expect(desk.close).toHaveBeenCalledTimes(1);
    });
  });

  it("changes nothing in the trash but puts back and deletes", async () => {
    const { drive, type, user } = await rendered();
    await type("2jD");
    await listed("Alps", "a2.txt", "b.jpg", "c.jpg", "notes.md");
    await type("gt");
    await listed("a1.txt");
    await user.click(await option("a1.txt"));
    for (const keys of [
      "yy",
      "dd",
      ":rename z.txt{Enter}",
      ":s/a/b/{Enter}",
      `:mv ${ALPS}{Enter}`,
      `:cp ${ALPS}{Enter}`,
      ":zip{Enter}",
      ":unzip{Enter}",
    ]) {
      await type(keys);
      expect(screen.getByText("Put it back first")).toBeInTheDocument();
      await type("{Escape}");
    }
    await listed("a1.txt");
    expect((await drive.service.list(ALPS)).items).toHaveLength(2);
    await type("gh");
    await listed("Alps", "a2.txt", "b.jpg", "c.jpg", "notes.md");
    await type("p");
    await screen.findByText("Nothing to paste");
  });

  it("lists every key", async () => {
    const { type } = await rendered();
    await type("?");
    const dialog = await screen.findByRole("dialog", { name: "Keys" });
    expect(within(dialog).getByText("Do the last change again")).toBeVisible();
    await type("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Keys" })).toBeNull();
    });
  });

  it("leaves letters to a field", async () => {
    const { type, user } = await rendered();
    await user.click(screen.getByRole("searchbox", { name: "Search files" }));
    await type("jdd");
    expect(screen.getByRole("searchbox")).toHaveValue("jdd");
  });
});
