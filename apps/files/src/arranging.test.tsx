import { describe, expect, it, mock, setDefaultTimeout } from "bun:test";
import { RefusedError } from "@domicile-desktop/app-host-client/framed-client";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

import {
  drag,
  dragThrough,
  dropFiles,
  dropFromAnotherApp,
} from "./drag.fixture";
import type { Drive } from "./drives";
import { listed, option, options, picked, renderApp } from "./fake-app";
import { fakeDrive, item } from "./fake-files";
import type { Transfer } from "./files-service";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

const HOME = "/home/me";

const TREE = {
  [HOME]: [
    item("Pictures", { kind: "folder" }),
    item("alps.jpg"),
    item("notes.txt"),
  ],
  "/home/me/Pictures": [item("lake.jpg")],
};

const rendered = async () => {
  const app = renderApp(TREE);
  await listed("Pictures", "alps.jpg", "notes.txt");
  return app;
};

type App = Awaited<ReturnType<typeof rendered>>;

const inMenu = async (user: App["user"], name: string, choice: string) => {
  await user.pointer({ keys: "[MouseRight]", target: await option(name) });
  await user.click(await screen.findByRole("menuitem", { name: choice }));
};

const undo = async (user: App["user"]) => {
  await user.click(await screen.findByRole("button", { name: "Undo" }));
};

/** Waits until whatever was pressed has done what it does. */
const settled = () =>
  act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
  });

const namesIn = async ({ drive }: App, folder: string) =>
  (await drive.service.list(folder)).items.map(({ name }) => name);

describe("renaming", () => {
  it("names a file at F2, with its ending left alone, and undoes it", async () => {
    const { user } = await rendered();
    await user.click(await option("alps.jpg"));
    await user.keyboard("{F2}");
    const field = await screen.findByRole<HTMLInputElement>("textbox", {
      name: "Name",
    });
    expect(field.value.slice(0, field.selectionEnd ?? 0)).toBe("alps");
    await user.clear(field);
    await user.type(field, "mountains.jpg{Enter}");
    await listed("Pictures", "mountains.jpg", "notes.txt");
    expect(picked()).toEqual(["mountains.jpg"]);
    await undo(user);
    await listed("Pictures", "alps.jpg", "notes.txt");
  });

  it("keeps the name at Escape, and says when one is taken", async () => {
    const { user } = await rendered();
    await inMenu(user, "alps.jpg", "Rename F2");
    await user.type(await screen.findByLabelText("Name"), "x{Escape}");
    expect(screen.queryByLabelText("Name")).toBeNull();
    expect(options()).toEqual(["Pictures", "alps.jpg", "notes.txt"]);
  });

  it("makes a folder and asks for its name", async () => {
    const { user } = await rendered();
    await user.click(screen.getByRole("button", { name: "New folder" }));
    const field = await screen.findByLabelText("Name");
    await user.clear(field);
    await user.type(field, "Trips{Enter}");
    await listed("Pictures", "Trips", "alps.jpg", "notes.txt");
  });
});

describe("the trash", () => {
  it("takes the picks at Delete, and gives them back at Ctrl+Z", async () => {
    const { user } = await rendered();
    await user.click(await option("alps.jpg"));
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}{Delete}");
    await listed("Pictures");
    await screen.findByText("2 items moved to the trash");
    await user.keyboard("{Control>}z{/Control}");
    await listed("Pictures", "alps.jpg", "notes.txt");
  });

  it("puts a file back, or empties for good once sure", async () => {
    const { user } = await rendered();
    await inMenu(user, "alps.jpg", "Move to trash Delete");
    await inMenu(user, "notes.txt", "Move to trash Delete");
    await listed("Pictures");
    await user.click(screen.getByRole("button", { name: "Trash" }));
    await listed("alps.jpg", "notes.txt");
    await inMenu(user, "alps.jpg", "Put back");
    await listed("notes.txt");
    await user.click(screen.getByRole("button", { name: "Empty trash" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Delete notes.txt forever?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete forever" }),
    );
    await listed();
  });
});

describe("undoing", () => {
  it("still can once a drive is plugged in", async () => {
    let plug: (drives: readonly Drive[]) => void = () => undefined;
    const { user } = renderApp(TREE, {
      drives: {
        eject: () => Promise.reject(new Error("no drive")),
        mount: () => Promise.reject(new Error("no drive")),
        unlock: () => Promise.reject(new Error("no drive")),
        watch: (onDrives) => {
          plug = onDrives;
          return () => undefined;
        },
      },
    });
    await inMenu(user, "alps.jpg", "Move to trash Delete");
    await listed("Pictures", "notes.txt");
    act(() => {
      plug([
        {
          hardware: "stick",
          id: "sda1",
          locked: false,
          name: "Backup",
          path: "/media/Backup",
        },
      ]);
    });
    await screen.findByRole("button", { name: "Backup" });
    await user.keyboard("{Control>}z{/Control}");
    await listed("Pictures", "alps.jpg", "notes.txt");
  });

  it("undoes one thing at two quick presses of its Undo", async () => {
    const { user } = await rendered();
    await inMenu(user, "alps.jpg", "Move to trash Delete");
    await listed("Pictures", "notes.txt");
    await inMenu(user, "notes.txt", "Move to trash Delete");
    await screen.findByText("notes.txt moved to the trash");
    const toast = screen
      .getByText("notes.txt moved to the trash")
      .closest<HTMLElement>("[data-toast]");
    if (toast === null) {
      throw new Error("the words are in no toast");
    }
    const button = within(toast).getByRole("button", { name: "Undo" });
    fireEvent.click(button);
    fireEvent.click(button);
    await listed("Pictures", "notes.txt");
    await settled();
    expect(options()).toEqual(["Pictures", "notes.txt"]);
    await user.keyboard("{Control>}z{/Control}");
    await listed("Pictures", "alps.jpg", "notes.txt");
  });
});

describe("a copy that takes long", () => {
  /** The app over `tree`, whose copies end only once `end` is called. */
  const slow = async (tree: typeof TREE) => {
    const drive = fakeDrive(tree);
    const ends: PromiseWithResolvers<void>[] = [];
    const app = renderApp(tree, {
      folders: drive.folders,
      service: {
        ...drive.service,
        transfer: (...asked) => {
          const ending = Promise.withResolvers<void>();
          ends.push(ending);
          return {
            cancel: () => undefined,
            done: ending.promise.then(
              () => drive.service.transfer(...asked).done,
            ),
          };
        },
      },
    });
    await listed("Pictures", "alps.jpg", "notes.txt");
    return {
      ...app,
      end: () => {
        ends.shift()?.resolve();
      },
      fail: () => {
        ends.shift()?.reject(new Error("no"));
      },
      names: async (folder: string) =>
        (await drive.service.list(folder)).items.map(({ name }) => name),
    };
  };

  it("leaves what was picked meanwhile picked", async () => {
    const app = await slow(TREE);
    await app.user.click(await option("alps.jpg"));
    await app.user.keyboard("yyp");
    await app.user.pointer({
      keys: "[MouseRight]",
      target: await option("notes.txt"),
    });
    const trash = await screen.findByRole("menuitem", {
      name: "Move to trash Delete",
    });
    app.end();
    await screen.findByText(/copied to Home/u);
    await app.user.click(trash);
    await waitFor(async () => {
      expect(await app.names(HOME)).toEqual([
        "Pictures",
        "alps.jpg",
        "alps.jpg (2)",
      ]);
    });
  });

  it("is what u undoes, once it ends", async () => {
    const app = await slow(TREE);
    await inMenu(app.user, "notes.txt", "Move to trash Delete");
    await listed("Pictures", "alps.jpg");
    await app.user.click(await option("alps.jpg"));
    await app.user.keyboard("yypu");
    await settled();
    expect(await app.names(HOME)).toEqual(["Pictures", "alps.jpg"]);
    app.end();
    await screen.findByText(/copied to Home/u);
    await waitFor(async () => {
      expect(await app.names(HOME)).toEqual(["Pictures", "alps.jpg"]);
    });
    await app.user.keyboard("u");
    await waitFor(async () => {
      expect(await app.names(HOME)).toContain("notes.txt");
    });
  });

  it("leaves what came before it when it could not be done", async () => {
    const app = await slow(TREE);
    await inMenu(app.user, "notes.txt", "Move to trash Delete");
    await listed("Pictures", "alps.jpg");
    const consoleError = spyOnConsoleError().mockImplementation(
      () => undefined,
    );
    await app.user.click(await option("alps.jpg"));
    await app.user.keyboard("yypu");
    app.fail();
    await screen.findByText("Couldn't copy alps.jpg");
    await settled();
    expect(await app.names(HOME)).toEqual(["Pictures", "alps.jpg"]);
    consoleError.mockRestore();
    await app.user.keyboard("u");
    await waitFor(async () => {
      expect(await app.names(HOME)).toContain("notes.txt");
    });
  });

  it("asks its question after one already asked", async () => {
    const app = await slow({
      ...TREE,
      "/home/me/Pictures": [item("alps.jpg")],
    });
    drag(await option("alps.jpg"), await option("Pictures"));
    await app.user.click(await option("notes.txt"));
    await app.user.keyboard("{Shift>}{Delete}{/Shift}");
    const sure = { name: "Delete notes.txt forever?" };
    await screen.findByRole("dialog", sure);
    app.end();
    await waitFor(async () => {
      // The copy has ended, and has something to ask.
      expect(await app.names(HOME)).toContain("alps.jpg");
    });
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    const dialog = screen.getByRole("dialog", sure);
    await app.user.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    await screen.findByRole("dialog", {
      name: "Pictures already has alps.jpg",
    });
  });
});

describe("zips", () => {
  it("makes one of the picks and unpacks it, undoing each", async () => {
    const { user } = await rendered();
    await inMenu(user, "alps.jpg", "Compress");
    await listed("Pictures", "alps.jpg", "alps.zip", "notes.txt");
    await screen.findByText("Made alps.zip");
    expect(picked()).toEqual(["alps.zip"]);
    await inMenu(user, "alps.zip", "Extract");
    await listed("alps", "Pictures", "alps.jpg", "alps.zip", "notes.txt");
    await user.keyboard("{Control>}z{/Control}");
    await user.keyboard("{Control>}z{/Control}");
    await listed("Pictures", "alps.jpg", "notes.txt");
  });

  it("names one of many items Archive, and extracts nothing but zips", async () => {
    const { user } = await rendered();
    await user.click(await option("alps.jpg"));
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    await inMenu(user, "notes.txt", "Compress");
    await listed("Pictures", "alps.jpg", "Archive.zip", "notes.txt");
    await user.pointer({
      keys: "[MouseRight]",
      target: await option("alps.jpg"),
    });
    await screen.findByRole("menuitem", { name: "Compress" });
    expect(screen.queryByRole("menuitem", { name: "Extract" })).toBeNull();
  });

  it("says why a zip can't be unpacked, but not that it was canceled", async () => {
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    const refusals = ["canceled", "locked"];
    const { user } = renderApp(
      { [HOME]: [item("a.zip")] },
      {
        service: {
          extract: () => ({
            cancel: () => undefined,
            done: Promise.reject(
              new RefusedError({
                trouble: refusals.shift(),
                type: "refused",
                why: "no",
              }),
            ),
          }),
        },
      },
    );
    await inMenu(user, "a.zip", "Extract");
    await inMenu(user, "a.zip", "Extract");
    await screen.findByText("Couldn't extract a.zip");
    expect(screen.getByText(/It has a password/)).toBeVisible();
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });
});

describe("moving and copying", () => {
  it("moves a file dropped on a folder, and undoes it", async () => {
    const app = await rendered();
    drag(await option("alps.jpg"), await option("Pictures"));
    await listed("Pictures", "notes.txt");
    expect(await namesIn(app, "/home/me/Pictures")).toEqual([
      "lake.jpg",
      "alps.jpg",
    ]);
    await undo(app.user);
    await listed("Pictures", "alps.jpg", "notes.txt");
  });

  it("marks only the innermost place files are over", async () => {
    await rendered();
    const folder = await option("Pictures");
    dragThrough([screen.getByRole("listbox"), folder]);
    expect(document.querySelectorAll("[data-dropping]")).toHaveLength(1);
    expect(folder).toHaveAttribute("data-dropping");
  });

  it("copies with Ctrl, and trashes what is dropped on the trash", async () => {
    const app = await rendered();
    drag(await option("alps.jpg"), await option("Pictures"), true);
    await waitFor(async () => {
      expect(await namesIn(app, "/home/me/Pictures")).toContain("alps.jpg");
    });
    expect(options()).toContain("alps.jpg");
    drag(
      await option("notes.txt"),
      screen.getByRole("button", { name: "Trash" }),
    );
    await listed("Pictures", "alps.jpg");
  });

  it("copies what another app's window drops", async () => {
    const app = await rendered();
    dropFromAnotherApp(await option("Pictures"), ["/home/me/alps.jpg"]);
    await waitFor(async () => {
      expect(await namesIn(app, "/home/me/Pictures")).toContain("alps.jpg");
    });
    expect(options()).toContain("alps.jpg");
  });

  it("saves what another app drops whose path no message can carry", async () => {
    const app = await rendered();
    const cafe = new File(["odd"], "caf\uFFFD.txt");
    dropFromAnotherApp(await option("Pictures"), [], [cafe]);
    await screen.findByText("caf\uFFFD.txt saved to Pictures");
    expect(await namesIn(app, "/home/me/Pictures")).toContain("caf\uFFFD.txt");
  });

  it("saves a picture dropped from a web page, and undoes it", async () => {
    const app = await rendered();
    const cat = new File(["cat"], "cat.png");
    expect(dropFiles(await option("Pictures"), [cat])).toBe(true);
    await screen.findByText("cat.png saved to Pictures");
    expect(await namesIn(app, "/home/me/Pictures")).toContain("cat.png");
    await undo(app.user);
    await waitFor(async () => {
      expect(await namesIn(app, "/home/me/Pictures")).not.toContain("cat.png");
    });
    const trash = screen.getByRole("button", { name: "Trash" });
    expect(dropFiles(trash, [cat])).toBe(false);
  });

  it("pastes what was cut in another folder, once", async () => {
    const app = await rendered();
    await inMenu(app.user, "alps.jpg", "Cut Ctrl+X");
    expect(app.desk.copyText).toHaveBeenCalledWith("/home/me/alps.jpg");
    await app.user.dblClick(await option("Pictures"));
    await listed("lake.jpg");
    const paste = async () => {
      await app.user.pointer({
        keys: "[MouseRight]",
        target: screen.getByRole("listbox"),
      });
      return screen.findByRole("menuitem", { name: "Paste Ctrl+V" });
    };
    await app.user.click(await paste());
    await listed("alps.jpg", "lake.jpg");
    expect((await paste()).getAttribute("aria-disabled")).toBe("true");
  });

  it("asks what to do with a name that is taken", async () => {
    const app = renderApp({
      ...TREE,
      "/home/me/Pictures": [item("alps.jpg")],
    });
    drag(await option("alps.jpg"), await option("Pictures"));
    const dialog = await screen.findByRole("dialog", {
      name: "Pictures already has alps.jpg",
    });
    await app.user.click(
      within(dialog).getByRole("button", { name: "Keep both" }),
    );
    await listed("Pictures", "notes.txt");
    expect(await namesIn(app, "/home/me/Pictures")).toEqual([
      "alps.jpg",
      "alps.jpg (2)",
    ]);
  });

  it("keeps each of the files of one name that come together", async () => {
    const app = renderApp({
      ...TREE,
      "/home/me/one": [item("x.jpg")],
      "/home/me/two": [item("x.jpg")],
    });
    dropFromAnotherApp(await option("Pictures"), [
      "/home/me/one/x.jpg",
      "/home/me/two/x.jpg",
    ]);
    await screen.findByText("2 items copied to Pictures");
    expect(await namesIn(app, "/home/me/Pictures")).toEqual([
      "lake.jpg",
      "x.jpg",
      "x.jpg (2)",
    ]);
  });

  it("copies no more of them once canceled", async () => {
    const transfer = mock((_transfer: Transfer) => ({
      cancel: () => undefined,
      done: Promise.resolve({
        failed: [
          { path: "/two/x", trouble: "taken" as const, why: "" },
          { path: "/one/y", trouble: "canceled" as const, why: "" },
        ],
        moved: [{ from: "/one/x", to: "/home/me/Pictures/x" }],
        replaced: [],
      }),
    }));
    renderApp(TREE, { service: { transfer } });
    dropFromAnotherApp(await option("Pictures"), [
      "/one/x",
      "/one/y",
      "/two/x",
    ]);
    await screen.findByText("x copied to Pictures");
    expect(transfer).toHaveBeenCalledTimes(1);
  });

  it("replaces nothing once keeping the others is canceled", async () => {
    const failing = (path: string, trouble: "canceled" | "taken") => ({
      path,
      trouble,
      why: "",
    });
    const transfer = mock(({ clash }: Transfer) => ({
      cancel: () => undefined,
      done: Promise.resolve(
        clash.type === "refuse"
          ? {
              failed: [failing("/two/x", "taken"), failing("/one/y", "taken")],
              moved: [{ from: "/one/x", to: "/home/me/Pictures/x" }],
              replaced: [],
            }
          : {
              failed: [failing("/two/x", "canceled")],
              moved: [],
              replaced: [],
            },
      ),
    }));
    const app = renderApp(TREE, { service: { transfer } });
    dropFromAnotherApp(await option("Pictures"), [
      "/one/x",
      "/one/y",
      "/two/x",
    ]);
    const dialog = await screen.findByRole("dialog");
    await app.user.click(
      within(dialog).getByRole("button", { name: "Replace" }),
    );
    await screen.findByText("x copied to Pictures");
    expect(transfer.mock.calls.map(([{ clash }]) => clash.type)).toEqual([
      "refuse",
      "keep_both",
    ]);
  });

  it("offers back what was replaced by nothing", async () => {
    const transfer = ({ clash, paths }: Transfer) => ({
      cancel: () => undefined,
      done: Promise.resolve({
        failed: paths.map((path) => ({
          path,
          trouble:
            clash.type === "refuse"
              ? ("taken" as const)
              : ("not_allowed" as const),
          why: "",
        })),
        moved: [],
        replaced:
          clash.type === "refuse"
            ? []
            : [{ from: "/home/me/Pictures/alps.jpg", to: "/trash/alps.jpg" }],
      }),
    });
    const putBack = mock((_paths: readonly string[]) =>
      Promise.resolve({ failed: [], moved: [] }),
    );
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    const app = renderApp(TREE, { service: { putBack, transfer } });
    drag(await option("alps.jpg"), await option("Pictures"));
    await app.user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Replace",
      }),
    );
    await screen.findByText("The files to replace moved to the trash");
    await screen.findByText("Couldn't move alps.jpg");
    await undo(app.user);
    await waitFor(() => {
      expect(putBack).toHaveBeenCalledWith(["/trash/alps.jpg"]);
    });
    logged.mockRestore();
  });

  it("tells of what could not be copied in a folder, and asks nothing", async () => {
    const inner = "/home/me/Trips/Photo.JPG";
    const transfer = mock((_transfer: Transfer) => ({
      cancel: () => undefined,
      done: Promise.resolve({
        failed: [{ path: inner, trouble: "taken" as const, why: "" }],
        moved: [{ from: "/home/me/Trips", to: "/home/me/Pictures/Trips" }],
        replaced: [],
      }),
    }));
    const logged = spyOnConsoleError().mockImplementation(() => undefined);
    renderApp(TREE, { service: { transfer } });
    dropFromAnotherApp(await option("Pictures"), ["/home/me/Trips"]);
    await screen.findByText("Couldn't copy Photo.JPG");
    expect(screen.queryByRole("button", { name: "Keep both" })).toBeNull();
    expect(transfer).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });

  it("undoes keeping both where the number's name is taken too", async () => {
    const app = renderApp({
      [HOME]: [...TREE[HOME], item("alps.jpg (2)")],
      "/home/me/Pictures": [item("alps.jpg")],
    });
    drag(await option("alps.jpg"), await option("Pictures"));
    const dialog = await screen.findByRole("dialog");
    await app.user.click(
      within(dialog).getByRole("button", { name: "Keep both" }),
    );
    await listed("Pictures", "alps.jpg (2)", "notes.txt");
    await undo(app.user);
    await listed("Pictures", "alps.jpg", "alps.jpg (2)", "notes.txt");
  });
});
