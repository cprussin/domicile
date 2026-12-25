import { describe, expect, it } from "bun:test";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  waitForElementToBeRemoved,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import type { Browser } from "./browser";
import type { FakePage } from "./fake-history";
import { fakeBrowser } from "./fake-history";
import type { ImportSource } from "./import-source";

const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 9, day, hour, minute).getTime();
const NOW = () => at(9, 15, 42);

const HISTORY: FakePage[] = [
  { title: "Cats", url: "https://www.cats.test/", visits: [at(9, 14, 5)] },
  { title: "", url: "https://untitled.test/page", visits: [at(9, 13, 0)] },
  { title: "Dogs", url: "https://dogs.test/", visits: [at(8, 9, 30)] },
  { title: "Birds", url: "https://birds.test/", visits: [at(6, 8, 0)] },
];

const CHROME: ImportSource = {
  account: undefined,
  from: "Google Chrome",
  id: "google-chrome/Default",
  lastImport: undefined,
  profile: "Personal",
};

/** The app over a copy of `pages`, with `overrides` on its browser. */
const renderApp = (
  pages: FakePage[] = HISTORY,
  overrides: Partial<Browser> = {},
) => {
  const history = pages.map((page) => ({ ...page, visits: [...page.visits] }));
  const { browser } = fakeBrowser(history);
  render(<App browser={{ ...browser, ...overrides }} now={NOW} />);
  return { history, user: userEvent.setup() };
};

/** Ends the leaving animation of each row removed, once there are some. */
const finishLeaving = async () => {
  const rows = await waitFor(() => {
    const leaving = document.querySelectorAll("li[data-leaving]");
    expect(leaving.length).toBeGreaterThan(0);
    return leaving;
  });
  for (const leaving of rows) {
    fireEvent.animationEnd(leaving);
  }
};

/** The titles of the rows, in order. */
const rows = () =>
  screen
    .queryAllByRole("checkbox")
    .map((box) => box.getAttribute("aria-label")?.replace("Select ", ""));

const row = (name: string) =>
  screen.getByRole("link", { name: new RegExp(name) }).closest("li") ??
  document.body;

describe(App, () => {
  describe("rendering", () => {
    it("lists visits under their days", async () => {
      renderApp();
      const today = await screen.findByRole("region", {
        name: "Today - Friday, October 9, 2026",
      });
      expect(
        within(today)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "2:05 PMCatshttps://www.cats.test/",
        "1:00 PMhttps://untitled.test/page",
      ]);
      expect(
        screen.getByRole("region", {
          name: "Yesterday - Thursday, October 8, 2026",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("region", { name: "Tuesday, October 6, 2026" }),
      ).toBeInTheDocument();
    });

    it("links each row to its page", async () => {
      renderApp();
      expect(await screen.findByRole("link", { name: /Cats/ })).toHaveAttribute(
        "href",
        "https://www.cats.test/",
      );
    });

    it("shows each page's icon, or a globe for a page without one", async () => {
      renderApp([
        {
          favicon: "data:image/png;base64,QQ==",
          title: "Cats",
          url: "https://www.cats.test/",
          visits: [at(9, 14, 5)],
        },
        { title: "Dogs", url: "https://dogs.test/", visits: [at(9, 9, 30)] },
      ]);
      const cats = await screen.findByRole("checkbox", { name: "Select Cats" });
      expect(within(cats).getByRole("presentation")).toHaveAttribute(
        "src",
        "data:image/png;base64,QQ==",
      );
      const dogs = screen.getByRole("checkbox", { name: "Select Dogs" });
      expect(within(dogs).queryByRole("presentation")).toBeNull();
      expect(dogs.querySelector("svg[data-favicon]")).not.toBeNull();
    });

    it("says when the history is empty", async () => {
      renderApp([]);
      expect(
        await screen.findByText("Your history is empty"),
      ).toBeInTheDocument();
    });

    it("says when loading fails", async () => {
      renderApp(HISTORY, {
        search: () => Promise.reject(new Error("no history service")),
      });
      expect(
        await screen.findByText("Couldn't load your history"),
      ).toBeInTheDocument();
      expect(screen.getByText("no history service")).toBeInTheDocument();
    });
  });

  describe("search", () => {
    it("lists only matching pages", async () => {
      const { user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.type(
        screen.getByRole("searchbox", { name: "Search history" }),
        "Dogs",
      );
      await waitForElementToBeRemoved(() =>
        screen.queryByRole("link", { name: /Cats/ }),
      );
      expect(screen.getByRole("link", { name: /Dogs/ })).toBeInTheDocument();
    });

    it("says when nothing matches", async () => {
      const { user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.type(
        screen.getByRole("searchbox", { name: "Search history" }),
        "zebras",
      );
      expect(await screen.findByText("No pages found")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Show everything" }));
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
      expect(
        await screen.findByRole("link", { name: /Cats/ }),
      ).toBeInTheDocument();
    });

    it("focuses on / and clears on Escape", async () => {
      const { user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.keyboard("/");
      const box = screen.getByRole("searchbox", { name: "Search history" });
      expect(box).toHaveFocus();
      await user.keyboard("cats{Escape}");
      expect(box).toHaveValue("");
    });

    it("focuses on Ctrl+F, on a layout without Latin letters too", async () => {
      renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      fireEvent.keyDown(document.body, {
        code: "KeyF",
        ctrlKey: true,
        key: "а",
      });
      expect(
        screen.getByRole("searchbox", { name: "Search history" }),
      ).toHaveFocus();
    });
  });

  describe("sites", () => {
    it("lists one site's pages, and every site's again", async () => {
      const { user } = renderApp([
        ...HISTORY,
        {
          title: "About cats.test",
          url: "https://news.test/",
          visits: [at(9, 10, 0)],
        },
      ]);
      const cats = await screen.findByRole("button", { name: "cats.test" });
      await user.click(cats);
      await waitFor(() => {
        expect(rows()).toEqual(["Cats"]);
      });
      expect(cats).toHaveAttribute("aria-pressed", "true");
      expect(
        screen.getByRole("button", { name: "dogs.test" }),
      ).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Show every site" }));
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
      expect(
        await screen.findByRole("link", { name: /Dogs/ }),
      ).toBeInTheDocument();
    });

    it("keeps offering every site while they load again, or can't", async () => {
      const { browser } = fakeBrowser(HISTORY);
      const again = Promise.withResolvers<never>();
      const searches: Browser["search"][] = [
        browser.search,
        browser.search,
        () => again.promise,
      ];
      const { user } = renderApp(HISTORY, {
        search: (query) => (searches.shift() ?? browser.search)(query),
      });
      await user.click(
        await screen.findByRole("button", { name: "cats.test" }),
      );
      await waitFor(() => {
        expect(rows()).toEqual(["Cats"]);
      });
      await user.click(screen.getByRole("button", { name: "Show every site" }));
      expect(rows()).toEqual([]);
      const offered = () => screen.queryByRole("button", { name: "dogs.test" });
      expect(offered()).toBeInTheDocument();

      again.reject(new Error("the desktop is locked"));
      await screen.findByText("the desktop is locked");
      expect(offered()).toBeInTheDocument();
    });
  });

  it("names the panel of days and sites", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Days and sites" }));
    expect(
      await screen.findByRole("dialog", { name: "Days and sites" }),
    ).toBeInTheDocument();
  });

  describe("days", () => {
    it("lists a picked day and earlier, and the newest again", async () => {
      const { user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.click(
        screen.getByRole("button", {
          name: "Thursday, October 8, 2026, visited",
        }),
      );
      await waitFor(() => {
        expect(rows()).toEqual(["Dogs", "Birds"]);
      });
      expect(
        screen.getByText("Thursday, October 8, 2026 and earlier"),
      ).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Show newest" }));
      expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
      expect(
        await screen.findByRole("link", { name: /Cats/ }),
      ).toBeInTheDocument();
    });
  });

  describe("selection", () => {
    it("selects rows, a range with Shift, and deletes them after asking", async () => {
      const { history, user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.click(screen.getByRole("checkbox", { name: "Select Cats" }));
      expect(
        screen.getByRole("toolbar", { name: "Selection" }),
      ).toHaveTextContent(/^1 selected/);
      await user.keyboard("{Shift>}");
      await user.click(screen.getByRole("checkbox", { name: "Select Dogs" }));
      await user.keyboard("{/Shift}");
      expect(
        screen.getByRole("toolbar", { name: "Selection" }),
      ).toHaveTextContent(/^3 selected/);

      await user.click(screen.getByRole("button", { name: "Delete" }));
      const dialog = await screen.findByRole("dialog", {
        name: "Remove selected items?",
      });
      await user.click(within(dialog).getByRole("button", { name: "Remove" }));
      await finishLeaving();
      expect(
        screen.getAllByRole("link").map((link) => link.textContent),
      ).toEqual(["Birdshttps://birds.test/"]);
      expect(screen.getByRole("link", { name: /Birds/ })).toHaveFocus();
      expect(history.map((page) => page.visits.length)).toEqual([0, 0, 0, 1]);
    });

    it("keeps the selection when Escape leaves an empty search", async () => {
      const { user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.click(screen.getByRole("checkbox", { name: "Select Cats" }));
      await user.keyboard("/");
      await user.keyboard("{Escape}");
      expect(
        screen.getByRole("checkbox", { name: "Select Cats" }),
      ).toBeChecked();
    });

    it("asks nothing about the rows on Delete in a dialog or a menu", async () => {
      const { user } = renderApp();
      await user.click(
        await screen.findByRole("checkbox", { name: "Select Cats" }),
      );
      const question = () =>
        screen.queryByRole("dialog", { name: "Remove selected items?" });

      await user.click(
        screen.getByRole("button", { name: "Actions for Dogs" }),
      );
      await screen.findByRole("menu");
      await user.keyboard("{Delete}");
      expect(question()).toBeNull();
      await user.keyboard("{Escape}");

      await user.click(
        screen.getByRole("button", { name: "Clear browsing data" }),
      );
      await screen.findByRole("dialog", { name: "Clear browsing data" });
      await user.keyboard("{Delete}");
      expect(question()).toBeNull();
    });

    it("clears the selection on Cancel", async () => {
      const { user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.click(screen.getByRole("checkbox", { name: "Select Cats" }));
      expect(
        screen.getByRole("link", { name: /Cats.*selected/ }),
      ).toBeInTheDocument();
      expect(screen.getByText("1 selected")).toHaveAttribute("role", "status");
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByRole("link", { name: /Cats/ })).toHaveFocus();
      expect(
        screen.getByRole("checkbox", { name: "Select Cats" }),
      ).not.toBeChecked();
    });
  });

  describe("keyboard", () => {
    it("moves between rows and selects with Space", async () => {
      const { user } = renderApp();
      const cats = await screen.findByRole("link", { name: /Cats/ });
      cats.focus();
      await user.keyboard("{ArrowDown}");
      expect(
        screen.getByRole("link", { name: /untitled\.test\/page/ }),
      ).toHaveFocus();
      await user.keyboard("k");
      expect(cats).toHaveFocus();
      await user.keyboard(" ");
      expect(
        screen.getByRole("checkbox", { name: "Select Cats" }),
      ).toBeChecked();
    });
  });

  describe("row actions", () => {
    it("removes a row from its menu", async () => {
      const { history, user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.click(
        within(row("Cats")).getByRole("button", { name: "Actions for Cats" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Remove from history" }),
      );
      await finishLeaving();
      expect(
        screen.queryByRole("link", { name: /Cats/ }),
      ).not.toBeInTheDocument();
      expect(history[0]?.visits).toEqual([]);
    });

    it("tells when a removal fails", async () => {
      const { user } = renderApp(HISTORY, {
        deleteVisits: () => Promise.reject(new Error("history is locked")),
      });
      await user.click(
        await screen.findByRole("button", { name: "Actions for Cats" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Remove from history" }),
      );
      expect(
        await screen.findByText("Couldn't update your history"),
      ).toBeInTheDocument();
      expect(screen.getByText("history is locked")).toBeInTheDocument();
    });

    it("tells of a failed removal once", async () => {
      const calls = { count: 0 };
      const { user } = renderApp(HISTORY, {
        deleteVisits: () => {
          calls.count += 1;
          return calls.count === 1
            ? Promise.reject(new Error("history is locked"))
            : Promise.resolve();
        },
      });
      for (const name of ["Cats", "Dogs"]) {
        await user.click(
          await screen.findByRole("button", { name: `Actions for ${name}` }),
        );
        await user.click(
          await screen.findByRole("menuitem", { name: "Remove from history" }),
        );
      }
      await finishLeaving();
      await screen.findAllByText("Couldn't update your history");
      await act(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, 50);
          }),
      );
      expect(screen.getAllByText("Couldn't update your history")).toHaveLength(
        1,
      );
    });

    it("keeps scrolling after a removal fails", async () => {
      const { user } = renderApp(HISTORY, {
        deleteVisits: () => Promise.reject(new Error("history is locked")),
      });
      await user.click(
        await screen.findByRole("button", { name: "Actions for Cats" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Remove from history" }),
      );
      await screen.findByText("history is locked");
      expect(
        screen.queryByRole("button", { name: "Try again" }),
      ).not.toBeInTheDocument();
    });

    it("lists only the row's site", async () => {
      const { user } = renderApp();
      await screen.findByRole("link", { name: /Cats/ });
      await user.click(
        within(row("Dogs")).getByRole("button", { name: "Actions for Dogs" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "More from this site" }),
      );
      expect(
        await screen.findByRole("heading", { level: 1, name: "dogs.test" }),
      ).toBeInTheDocument();
      await waitFor(() => {
        expect(rows()).toEqual(["Dogs"]);
      });
    });

    it("clears the row's site's cookies", async () => {
      const cleared = new Promise((resolve) => {
        const { user } = renderApp(HISTORY, {
          clearSiteData: (url) => {
            resolve(url);
            return Promise.resolve();
          },
        });
        screen
          .findByRole("button", { name: "Actions for Dogs" })
          .then(async (button) => {
            await user.click(button);
            await user.click(
              await screen.findByRole("menuitem", {
                name: "Clear cookies for this site",
              }),
            );
          })
          .catch(() => undefined);
      });
      expect(await cleared).toBe("https://dogs.test/");
      expect(
        await screen.findByText("Cookies cleared for dogs.test"),
      ).toBeInTheDocument();
    });

    it("reports a site's cookies it couldn't clear", async () => {
      const { user } = renderApp(HISTORY, {
        clearSiteData: () => Promise.reject(new Error("profile is busy")),
      });
      await screen.findByRole("link", { name: /Dogs/ });
      await user.click(
        within(row("Dogs")).getByRole("button", { name: "Actions for Dogs" }),
      );
      await user.click(
        await screen.findByRole("menuitem", {
          name: "Clear cookies for this site",
        }),
      );
      expect(await screen.findByText("profile is busy")).toBeInTheDocument();
    });

    it("opens a row in a new window from its context menu", async () => {
      const opened = new Promise((resolve) => {
        const { user } = renderApp(HISTORY, {
          openInNewWindow: (url) => {
            resolve(url);
            return Promise.resolve();
          },
        });
        screen
          .findByRole("link", { name: /Dogs/ })
          .then(async (link) => {
            await user.pointer({ keys: "[MouseRight]", target: link });
            await user.click(
              await screen.findByRole("menuitem", {
                name: "Open in new window",
              }),
            );
          })
          .catch(() => undefined);
      });
      expect(await opened).toBe("https://dogs.test/");
    });

    it("opens a row in a new window on click", async () => {
      const opened = new Promise((resolve) => {
        const { user } = renderApp(HISTORY, {
          openInNewWindow: (url) => {
            resolve(url);
            return Promise.resolve();
          },
        });
        screen
          .findByRole("link", { name: /Dogs/ })
          .then(async (link) => {
            await user.click(link);
          })
          .catch(() => undefined);
      });
      expect(await opened).toBe("https://dogs.test/");
    });

    it("copies a row's link", async () => {
      const copied = new Promise((resolve) => {
        const { user } = renderApp(HISTORY, {
          copyText: (text) => {
            resolve(text);
            return Promise.resolve();
          },
        });
        screen
          .findByRole("button", { name: "Actions for Birds" })
          .then(async (button) => {
            await user.click(button);
            await user.click(
              await screen.findByRole("menuitem", { name: "Copy link" }),
            );
          })
          .catch(() => undefined);
      });
      expect(await copied).toBe("https://birds.test/");
      expect(await screen.findByText("Link copied")).toBeInTheDocument();
    });
  });

  it("imports another browser's history and lists it", async () => {
    const page = { title: "Foxes", url: "https://foxes.test/" };
    const history: FakePage[] = [];
    const { browser, changed } = fakeBrowser(history);
    render(
      <App
        browser={{
          ...browser,
          importHistory: () => {
            history.push({ ...page, visits: [at(9, 10, 0)] });
            changed();
            return Promise.resolve(1);
          },
          importSources: () =>
            Promise.resolve({ imported: false, sources: [CHROME] }),
        }}
        now={NOW}
      />,
    );
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", {
        name: "Import from another browser",
      }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Import history",
    });
    await within(dialog).findByRole("radio", { name: /Personal/ });
    await user.click(within(dialog).getByRole("button", { name: "Import" }));
    expect(await screen.findByText("Imported 1 visit")).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: /Foxes/ }),
    ).toBeInTheDocument();
  });

  it("removes imported history from the import dialog", async () => {
    const { user } = renderApp(HISTORY, {
      importSources: () =>
        Promise.resolve({ imported: true, sources: [CHROME] }),
      removeImportedHistory: () => Promise.resolve(),
    });
    await user.click(screen.getByRole("button", { name: "Import" }));
    await user.click(
      await screen.findByRole("button", { name: "Remove imported history" }),
    );
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    expect(
      await screen.findByText("Imported history removed"),
    ).toBeInTheDocument();
  });

  it("opens the dialog to clear browsing data, from beside the list it would scroll with", async () => {
    const { user } = renderApp();
    const sidebar = screen.getByRole("complementary");
    await user.click(
      within(sidebar).getByRole("button", { name: "Clear browsing data" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Clear browsing data" }),
    ).toBeInTheDocument();
  });

  it("offers importing and clearing in a menu, for a narrow window", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Clear browsing data" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Clear browsing data" }),
    ).toBeInTheDocument();
  });
});
