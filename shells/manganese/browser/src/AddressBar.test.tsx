import { describe, expect, it, jest } from "bun:test";
import { ConnectionSafety } from "@domicile-desktop/manganese-address/connection-safety";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { css } from "../styled-system/css";
import { AddressBar } from "./AddressBar";
import type { PageHistoryChoice } from "./page-history";

/** Shared props; each case overrides what it tests. */
const BAR = {
  address: "https://example.com",
  canGoBack: false,
  canGoForward: false,
  downloadsBlocked: false,
  history: undefined,
  holdZoom: false,
  isPrivate: false,
  loading: false,
  loadProgress: 0,
  onBack: () => undefined,
  onBackInNewWindow: () => undefined,
  onForward: () => undefined,
  onForwardInNewWindow: () => undefined,
  onLeave: () => undefined,
  onNavigate: () => undefined,
  onOpenBlockedPopup: () => undefined,
  onOpenPrivacySettings: () => undefined,
  onReload: () => undefined,
  onSetAdBlocking: () => undefined,
  onSetPrivacyProtection: () => undefined,
  onSetSitePermission: () => undefined,
  onShowAllHistory: () => undefined,
  onShowHidden: () => undefined,
  onStop: () => undefined,
  onZoomIn: () => undefined,
  onZoomOut: () => undefined,
  onZoomReset: () => undefined,
  permissionRequest: undefined,
  privacy: undefined,
  security: ConnectionSafety.Secure,
  sitePermissions: [],
  suggestPages: () => Promise.resolve([]),
  visited: ["https://example.com"],
  zoom: 1,
} as const;

const address = (): HTMLInputElement =>
  screen.getByRole("combobox", { name: "Address" });

const control = (name: string): HTMLElement =>
  screen.getByRole("button", { name });

/** A middle click, which arrives as `auxclick`, not `click`. */
const middleClick = (): MouseEvent =>
  new MouseEvent("auxclick", { bubbles: true, button: 1 });

describe("AddressBar", () => {
  it("shuts its lock when a page turns out to be secure", () => {
    const { rerender } = render(
      <AddressBar {...BAR} security={ConnectionSafety.Unstated} />,
    );
    expect(document.querySelector("[data-part=shackle]")).toBeNull();
    rerender(<AddressBar {...BAR} />);

    expect(document.querySelector("[data-part=shackle]")).not.toBeNull();
  });

  it("shows where the window was sent", () => {
    render(<AddressBar {...BAR} />);

    expect(address()).toHaveValue("https://example.com");
  });

  // The two are cut short from different ends, as in Chrome.
  it("draws the site apart from the page while nobody is typing", async () => {
    render(<AddressBar {...BAR} address="https://a.example.org/docs" />);

    expect(screen.getByText("https://a.example.org")).toBeInTheDocument();
    expect(screen.getByText("/docs")).toBeInTheDocument();

    await userEvent.type(address(), "x");

    expect(screen.queryByText("https://a.example.org")).toBeNull();
  });

  // The open tab above is the same color, so the two read as one piece of
  // chrome.
  it("is the same surface as the open tab above", () => {
    render(<AddressBar {...BAR} />);

    expect(address().closest("form")?.className).toContain(
      css({ backgroundColor: "chrome" }),
    );
  });

  // Chips keep their words' width, so in a narrow window they ran off its edge.
  it("shows its chips as icons in a narrow window", () => {
    render(
      <AddressBar
        {...BAR}
        downloadsBlocked
        privacy={{
          blocked: 0,
          blockedPopups: [
            { id: 1, reason: "noClick", url: "https://ads.example" },
          ],
          hidden: [],
          mode: "standard",
          protections: {},
          setFor: "profile",
          site: "example.com",
        }}
      />,
    );

    expect(address().closest("form")).toHaveClass(
      ...css({
        "@container (max-width: 36rem)": {
          "& [data-chip] > span": { srOnly: true },
        },
        containerType: "inline-size",
      }).split(" "),
    );
    expect(control("Downloads blocked")).toHaveAttribute("data-chip");
    expect(control("Popup blocked")).toHaveAttribute("data-chip");
  });

  describe("a private window", () => {
    it("says it is private beside the address", () => {
      render(<AddressBar {...BAR} isPrivate />);

      expect(screen.getByText("Private")).toBeInTheDocument();
    });

    it("says nothing of the kind for an ordinary window", () => {
      render(<AddressBar {...BAR} />);

      expect(screen.queryByText("Private")).toBeNull();
    });
  });

  describe("the profile button", () => {
    const PROFILES = [
      {
        color: "#0d9488",
        configSites: [],
        enabledExtensions: [],
        extensions: [],
        id: "personal",
        isDefault: true,
        isDefaultPrivate: false,
        isPrivate: false,
        lockedExtensions: [],
        name: "Personal",
        pinnedSites: [],
      },
      {
        color: "#d97706",
        configSites: [],
        enabledExtensions: [],
        extensions: [],
        id: "work",
        isDefault: false,
        isDefaultPrivate: false,
        isPrivate: false,
        lockedExtensions: [],
        name: "Work",
        pinnedSites: [],
      },
    ] as const;

    const withProfiles = (
      calls: string[],
      pinned?: { locked: boolean; profile: string; site: string },
      extensions?: readonly {
        enabled: boolean;
        icon: string;
        id: string;
        locked: boolean;
        name: string;
      }[],
    ) => ({
      extensions,
      onMove: (id: string) => {
        calls.push(`move ${id}`);
      },
      onOpenInNew: (id: string) => {
        calls.push(`open ${id}`);
      },
      onPin: (id: string) => {
        calls.push(`pin ${id}`);
      },
      onSwitchExtension: (id: string, on: boolean) => {
        calls.push(`switch ${id} ${on ? "on" : "off"}`);
      },
      pinned,
      profile: PROFILES[1],
      profiles: PROFILES,
    });

    it("names the page's profile, private or not", () => {
      render(<AddressBar {...BAR} isPrivate profile={withProfiles([])} />);

      expect(control("Browser profile: Work")).toBeInTheDocument();
      expect(screen.queryByText("Private")).toBeNull();
    });

    it("moves the page to another profile", async () => {
      const calls: string[] = [];
      render(<AddressBar {...BAR} profile={withProfiles(calls)} />);

      await userEvent.click(control("Browser profile: Work"));
      await userEvent.click(control("Move this page to Personal"));

      expect(calls).toStrictEqual(["move personal"]);
    });

    it("leaves the page where it is for its own profile", async () => {
      const calls: string[] = [];
      render(<AddressBar {...BAR} profile={withProfiles(calls)} />);

      await userEvent.click(control("Browser profile: Work"));
      await userEvent.click(control("Work, this page's profile"));

      expect(calls).toStrictEqual([]);
    });

    it("opens the page in a new window of a profile", async () => {
      const calls: string[] = [];
      render(<AddressBar {...BAR} profile={withProfiles(calls)} />);

      await userEvent.click(control("Browser profile: Work"));
      await userEvent.click(control("Open in a new Personal window"));

      expect(calls).toStrictEqual(["open personal"]);
    });

    it("opens the page in a new window of a profile Ctrl+clicked", async () => {
      const calls: string[] = [];
      render(<AddressBar {...BAR} profile={withProfiles(calls)} />);

      await userEvent.click(control("Browser profile: Work"));
      fireEvent.click(control("Move this page to Personal"), { ctrlKey: true });

      expect(calls).toStrictEqual(["open personal"]);
    });

    it("pins the page's site to a profile", async () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          profile={withProfiles(calls, {
            locked: false,
            profile: "work",
            site: "github.com/acme",
          })}
        />,
      );

      await userEvent.click(control("Browser profile: Work"));
      expect(
        control("github.com/acme opens in Work by default"),
      ).toHaveAttribute("aria-pressed", "true");
      expect(
        screen.getByText("github.com/acme is pinned to Work."),
      ).toBeVisible();
      await userEvent.click(
        control("Open github.com/acme in Personal by default"),
      );

      expect(calls).toStrictEqual(["pin personal"]);
    });

    it("says a site with no pin opens in the default profile", async () => {
      render(
        <AddressBar
          {...BAR}
          profile={withProfiles([], {
            locked: false,
            profile: "personal",
            site: "news.example",
          })}
        />,
      );

      await userEvent.click(control("Browser profile: Work"));

      expect(
        screen.getByText(
          "news.example opens in Personal, your default profile.",
        ),
      ).toBeVisible();
    });

    it("offers no pins for a site the config pins", async () => {
      render(
        <AddressBar
          {...BAR}
          profile={withProfiles([], {
            locked: true,
            profile: "work",
            site: "*.acme.com",
          })}
        />,
      );

      await userEvent.click(control("Browser profile: Work"));

      expect(
        screen.getByText("Your config opens *.acme.com in Work."),
      ).toBeVisible();
      expect(screen.queryByRole("button", { name: /by default$/ })).toBeNull();
    });

    it("switches the profile's extensions, but not those the config switches", async () => {
      const calls: string[] = [];
      const icon = "data:image/png;base64,";
      render(
        <AddressBar
          {...BAR}
          profile={withProfiles(calls, undefined, [
            { enabled: false, icon, id: "b", locked: false, name: "Bitwarden" },
            { enabled: true, icon, id: "o", locked: true, name: "1Password" },
          ])}
        />,
      );

      await userEvent.click(control("Browser profile: Work"));
      expect(screen.getByText("Extensions in Work")).toBeVisible();
      expect(screen.getByRole("switch", { name: "1Password" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(
        screen.getByRole("img", { name: "Set in your config" }),
      ).toBeVisible();
      await userEvent.click(screen.getByRole("switch", { name: "Bitwarden" }));

      expect(calls).toStrictEqual(["switch b on"]);
    });

    it("offers no pins for a page that is no web site", async () => {
      render(<AddressBar {...BAR} profile={withProfiles([])} />);

      await userEvent.click(control("Browser profile: Work"));

      expect(screen.queryByRole("button", { name: /by default$/ })).toBeNull();
    });
  });

  describe("protections", () => {
    const PRIVACY = {
      blocked: 23,
      blockedPopups: [],
      hidden: [],
      mode: "standard",
      protections: {},
      setFor: "profile",
      site: "nytimes.com",
    } as const;

    it("sit at the end of the address field, with no count", () => {
      render(<AddressBar {...BAR} privacy={PRIVACY} />);

      const field = screen.getByRole("combobox", { name: "Address" });
      const shield = control("Protections");

      expect(
        field.compareDocumentPosition(shield) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.queryByText(/23/)).toBeNull();
    });

    it("show nothing for a page that is never blocked", () => {
      render(<AddressBar {...BAR} />);

      expect(screen.queryByRole("button", { name: /^Protections/ })).toBeNull();
    });
  });

  it("puts the site permissions just after the connection", () => {
    render(<AddressBar {...BAR} />);

    const buttons = screen.getAllByRole("button");
    const connection = buttons.indexOf(
      screen.getByRole("button", { name: /^Connection/ }),
    );

    expect(buttons[connection + 1]).toBe(control("Site permissions"));
  });

  // One button for Reload and Stop, since only one applies at a time.
  describe("the reload button", () => {
    it("reloads the page while nothing is arriving", async () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onReload={() => {
            calls.push("reload");
          }}
        />,
      );

      await userEvent.click(control("Reload"));

      expect(calls).toStrictEqual(["reload"]);
      expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    });

    it("becomes a stop button while a page is arriving", async () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          loading
          onStop={() => {
            calls.push("stop");
          }}
        />,
      );

      await userEvent.click(control("Stop"));

      expect(calls).toStrictEqual(["stop"]);
      expect(screen.queryByRole("button", { name: "Reload" })).toBeNull();
    });

    it("spins its arrow into the X, in the same drawing, as a page starts arriving", () => {
      const { rerender } = render(<AddressBar {...BAR} />);
      const svg = control("Reload").querySelector("svg");
      rerender(<AddressBar {...BAR} loading />);

      expect(control("Stop").querySelector("svg")).toBe(svg);
      expect(
        control("Stop").querySelector("[data-part=arrow]"),
      ).toHaveAttribute("data-state", "hidden");
    });
  });

  describe("the loading bar", () => {
    it("says how far a page that is arriving has loaded", () => {
      render(<AddressBar {...BAR} loading loadProgress={0.4} />);

      expect(
        screen.getByRole("progressbar", { name: "Loading" }),
      ).toHaveAttribute("aria-valuenow", "40");
    });

    it("is gone once the page has arrived", () => {
      render(<AddressBar {...BAR} />);

      expect(screen.queryByRole("progressbar")).toBeNull();
    });
  });

  // A button that would do nothing is disabled.
  describe("the history controls", () => {
    it("grays out what the history cannot reach", () => {
      render(<AddressBar {...BAR} />);

      expect(control("Back")).toBeDisabled();
      expect(control("Forward")).toBeDisabled();
    });

    it("sends the page back and forward when it can", async () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          canGoBack
          canGoForward
          onBack={() => {
            calls.push("back");
          }}
          onForward={() => {
            calls.push("forward");
          }}
        />,
      );

      await userEvent.click(control("Back"));
      await userEvent.click(control("Forward"));

      expect(calls).toStrictEqual(["back", "forward"]);
    });

    // As a middle click on Chrome's back button opens a tab.
    it("goes back and forward in a new window on a middle click or a Ctrl+click", () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          canGoBack
          canGoForward
          onBack={() => {
            calls.push("back");
          }}
          onBackInNewWindow={() => {
            calls.push("back in a new window");
          }}
          onForward={() => {
            calls.push("forward");
          }}
          onForwardInNewWindow={() => {
            calls.push("forward in a new window");
          }}
        />,
      );

      fireEvent(control("Back"), middleClick());
      fireEvent.click(control("Forward"), { ctrlKey: true });

      expect(calls).toStrictEqual([
        "back in a new window",
        "forward in a new window",
      ]);
    });

    it("leaves a right click alone", () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          canGoBack
          onBackInNewWindow={() => {
            calls.push("back in a new window");
          }}
        />,
      );

      fireEvent(
        control("Back"),
        new MouseEvent("auxclick", { bubbles: true, button: 2 }),
      );

      expect(calls).toStrictEqual([]);
    });
  });

  // As Chrome's back and forward menus.
  describe("the history menus", () => {
    const entry = (id: number, title: string) => ({
      favicon: "",
      id,
      title,
      url: `https://example.com/${id}`,
    });

    /** A history with `back` behind the page and `forward` ahead of it. */
    const historyOf = (
      back: ReturnType<typeof entry>[],
      forward: ReturnType<typeof entry>[] = [],
      went: string[] = [],
    ): PageHistoryChoice => ({
      go: (id) => {
        went.push(`go ${id}`);
      },
      goInNewWindow: (id) => {
        went.push(`new window ${id}`);
      },
      list: () => Promise.resolve({ back, forward }),
    });

    const menuItems = async (): Promise<string[]> => {
      const menu = await screen.findByRole("menu");
      return within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent ?? "");
    };

    /**
     * Holds the primary button down on `control` past a long press (Chrome's
     * 500ms), on fake timers, so the test waits on no clock.
     */
    const holdDown = (control: Element) => {
      jest.useFakeTimers();
      try {
        fireEvent.pointerDown(control, { button: 0 });
        act(() => {
          jest.advanceTimersByTime(500);
        });
      } finally {
        jest.useRealTimers();
      }
    };

    it("lists the pages behind on a right click on Back, nearest first", async () => {
      render(
        <AddressBar
          {...BAR}
          canGoBack
          history={historyOf([entry(2, "Two"), entry(1, "One")])}
        />,
      );

      fireEvent.contextMenu(control("Back"));

      expect(await menuItems()).toStrictEqual([
        "Two",
        "One",
        "Show full history",
      ]);
    });

    it("lists the pages ahead on a right click on Forward", async () => {
      render(
        <AddressBar
          {...BAR}
          canGoForward
          history={historyOf([entry(1, "One")], [entry(3, "Three")])}
        />,
      );

      fireEvent.contextMenu(control("Forward"));

      expect(await menuItems()).toStrictEqual(["Three", "Show full history"]);
    });

    it("opens on holding Back, without going back", async () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          canGoBack
          history={historyOf([entry(1, "One")])}
          onBack={() => {
            calls.push("back");
          }}
        />,
      );

      // Found first: the open menu hides the rest of the page from queries.
      const back = control("Back");
      holdDown(back);
      expect(await menuItems()).toStrictEqual(["One", "Show full history"]);
      fireEvent.pointerUp(back, { button: 0 });
      fireEvent.click(back, { detail: 1 });

      expect(calls).toStrictEqual([]);
    });

    // The release after a long press lands on the menu's backdrop, so no
    // click follows it to the button.
    it("still goes back from the keyboard after a long press", async () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          canGoBack
          history={historyOf([entry(1, "One")])}
          onBack={() => {
            calls.push("back");
          }}
        />,
      );
      const back = control("Back");
      holdDown(back);
      await menuItems();
      fireEvent.click(back, { detail: 0 });

      expect(calls).toStrictEqual(["back"]);
    });

    it("goes back on a slow click from an engine without history entries", () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          canGoBack
          onBack={() => {
            calls.push("back");
          }}
        />,
      );
      const back = control("Back");
      holdDown(back);
      fireEvent.pointerUp(back, { button: 0 });
      fireEvent.click(back, { detail: 1 });

      expect(calls).toStrictEqual(["back"]);
    });

    it("lists at most twelve pages, as Chrome does", async () => {
      const back = Array.from({ length: 20 }, (_, index) =>
        entry(index, `Page ${index}`),
      );
      render(<AddressBar {...BAR} canGoBack history={historyOf(back)} />);

      fireEvent.contextMenu(control("Back"));

      expect(await menuItems()).toHaveLength(13);
    });

    it("goes to a picked page, or opens it in a new window on a middle click or a Ctrl+click", async () => {
      const went: string[] = [];
      render(
        <AddressBar
          {...BAR}
          canGoBack
          history={historyOf([entry(2, "Two"), entry(1, "One")], [], went)}
        />,
      );

      fireEvent.contextMenu(control("Back"));
      await menuItems();
      fireEvent(screen.getByRole("menuitem", { name: "Two" }), middleClick());
      fireEvent.contextMenu(control("Back"));
      await menuItems();
      fireEvent.click(screen.getByRole("menuitem", { name: "Two" }), {
        ctrlKey: true,
      });
      fireEvent.contextMenu(control("Back"));
      await menuItems();
      await userEvent.click(screen.getByRole("menuitem", { name: "One" }));

      expect(went).toStrictEqual(["new window 2", "new window 2", "go 1"]);
    });

    it("opens the History app from Show full history", async () => {
      const opened = new Promise<void>((resolve) => {
        render(
          <AddressBar
            {...BAR}
            canGoBack
            history={historyOf([entry(1, "One")])}
            onShowAllHistory={resolve}
          />,
        );
      });

      fireEvent.contextMenu(control("Back"));
      await menuItems();
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Show full history" }),
      );

      await opened;
    });

    it("opens nothing from an engine without history entries", () => {
      render(<AddressBar {...BAR} canGoBack />);

      fireEvent.contextMenu(control("Back"));

      expect(screen.queryByRole("menu")).toBeNull();
    });
  });

  describe("a click on the address", () => {
    const selected = () =>
      address().value.slice(
        address().selectionStart ?? 0,
        address().selectionEnd ?? 0,
      );

    it("selects all of it, so typing replaces it", async () => {
      render(<AddressBar {...BAR} />);

      await userEvent.click(address());

      expect(selected()).toBe("https://example.com");
    });

    // A browser collapses a selection that is pressed on only after the click.
    it("selects nothing left over from the last time", () => {
      render(<AddressBar {...BAR} />);
      address().setSelectionRange(8, 15);

      fireEvent.mouseDown(address());

      expect(selected()).toBe("");
    });

    it("places the caret in an address already being edited", async () => {
      render(<AddressBar {...BAR} />);
      await userEvent.click(address());

      await userEvent.pointer({
        keys: "[MouseLeft]",
        offset: 8,
        target: address(),
      });

      expect(selected()).toBe("");
      expect(address().selectionStart).toBe(8);
    });

    it("keeps what a drag across it selected", async () => {
      render(<AddressBar {...BAR} />);

      await userEvent.pointer([
        { keys: "[MouseLeft>]", offset: 8, target: address() },
        { offset: 15 },
        { keys: "[/MouseLeft]" },
      ]);

      expect(selected()).toBe("example");
    });
  });

  describe("what Enter does", () => {
    it("loads a bare host over https", async () => {
      const sent: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onNavigate={(url) => {
            sent.push(url);
          }}
        />,
      );

      await userEvent.clear(address());
      await userEvent.type(address(), "docs.example.com{Enter}");

      expect(sent).toStrictEqual(["https://docs.example.com"]);
    });

    it("searches for a line that is not an address", async () => {
      const sent: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onNavigate={(url) => {
            sent.push(url);
          }}
        />,
      );

      await userEvent.clear(address());
      await userEvent.type(address(), "how tall is a giraffe{Enter}");

      expect(sent).toStrictEqual([
        "https://google.com/search?q=how%20tall%20is%20a%20giraffe",
      ]);
    });

    // As after Ctrl+L, with nothing typed and so no suggestions.
    it("loads the page's own address again", async () => {
      const sent: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onNavigate={(url) => {
            sent.push(url);
          }}
        />,
      );

      address().focus();
      await userEvent.keyboard("{Enter}");

      expect(sent).toStrictEqual(["https://example.com"]);
    });

    it("does nothing at all on an empty line", async () => {
      const sent: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onNavigate={(url) => {
            sent.push(url);
          }}
        />,
      );

      await userEvent.clear(address());
      await userEvent.type(address(), "{Enter}");

      expect(sent).toStrictEqual([]);
    });
  });

  describe("the suggestions", () => {
    /** What the browser finds: the guide, for the first letters of its title. */
    const suggestPages = (text: string) =>
      Promise.resolve(
        "the guide".startsWith(text) && text !== ""
          ? [{ title: "The guide", url: "https://docs.example.com/guide" }]
          : [],
      );
    const GUIDE = "The guide · https://docs.example.com/guide";

    it("offers the visited pages the browser finds, and loads the one taken", async () => {
      const sent: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onNavigate={(url) => {
            sent.push(url);
          }}
          suggestPages={suggestPages}
        />,
      );

      await userEvent.clear(address());
      await userEvent.type(address(), "the gu");
      await userEvent.click(await screen.findByText(GUIDE));

      expect(sent).toStrictEqual(["https://docs.example.com/guide"]);
    });

    it("searches for the line on Enter, not the page under it", async () => {
      const sent: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onNavigate={(url) => {
            sent.push(url);
          }}
          suggestPages={suggestPages}
        />,
      );

      await userEvent.clear(address());
      await userEvent.type(address(), "the gu");
      await screen.findByText(GUIDE);
      await userEvent.keyboard("{Enter}");

      expect(sent).toStrictEqual(["https://google.com/search?q=the%20gu"]);
    });

    it("hides a visited page from an agent's screenshot", async () => {
      render(<AddressBar {...BAR} suggestPages={suggestPages} />);

      await userEvent.clear(address());
      await userEvent.type(address(), "the gu");

      expect(await screen.findByText(GUIDE)).toHaveAttribute(
        "data-domicile-private",
      );
    });

    it("offers the window's own pages before anything is typed, but not a private window's", async () => {
      const own = "https://shown.example.com";
      const { rerender } = render(<AddressBar {...BAR} visited={[own]} />);
      await userEvent.clear(address());
      await userEvent.keyboard("{ArrowDown}");
      expect(await screen.findByText(own)).toBeVisible();

      rerender(<AddressBar {...BAR} isPrivate visited={[own]} />);

      expect(screen.queryByText(own)).toBeNull();
    });
  });

  describe("a line for an extension", () => {
    const setup = () => {
      const heard: string[][] = [];
      const typing = {
        enter: (id: string, text: string) => {
          heard.push(["enter", id, text]);
        },
        list: () =>
          Promise.resolve([
            { description: "", id: "gh-id", keyword: "gh", name: "GitHub" },
          ]),
        stop: () => {
          heard.push(["stop"]);
        },
        suggest: (id: string, text: string) => {
          heard.push(["suggest", id, text]);
          return Promise.resolve({
            description: "Search GitHub for %s",
            suggestions:
              text === "is"
                ? [{ content: "issues/12", description: "Issue 12" }]
                : [],
          });
        },
      };
      const sent: string[] = [];
      let left = 0;
      render(
        <AddressBar
          {...BAR}
          extensionTyping={typing}
          onLeave={() => {
            left += 1;
          }}
          onNavigate={(url) => {
            sent.push(url);
          }}
        />,
      );
      return { heard, left: () => left, sent };
    };

    const typeLine = async (line: string) => {
      await userEvent.clear(address());
      await userEvent.type(address(), line);
    };

    it("goes to the extension letter by letter, and on Enter, not to a search", async () => {
      const { heard, left, sent } = setup();

      await typeLine("gh is");
      expect(await screen.findByText("Search GitHub for is")).toBeVisible();
      await userEvent.keyboard("{Enter}");

      expect(heard).toStrictEqual([
        ["suggest", "gh-id", ""],
        ["suggest", "gh-id", "i"],
        ["suggest", "gh-id", "is"],
        ["enter", "gh-id", "is"],
        ["stop"],
      ]);
      expect(sent).toStrictEqual([]);
      expect(left()).toBe(1);
      expect(address()).toHaveValue(BAR.address);
    });

    it("offers what the extension suggests, hidden from an agent's screenshot", async () => {
      const { heard } = setup();

      await typeLine("gh is");
      const issue = await screen.findByText("Issue 12");
      expect(issue).toHaveAttribute("data-domicile-private");
      await userEvent.click(issue);

      expect(heard.slice(3)).toStrictEqual([
        ["enter", "gh-id", "issues/12"],
        ["stop"],
      ]);
      expect(address()).toHaveValue(BAR.address);
    });

    it("tells the extension when the user leaves its keyword", async () => {
      const { heard, sent } = setup();

      await typeLine("gh i");
      await screen.findByText("Search GitHub for i");
      await userEvent.keyboard("{Escape}");

      expect(heard.at(-1)).toStrictEqual(["stop"]);
      await typeLine("ghost{Enter}");
      expect(sent).toStrictEqual(["https://google.com/search?q=ghost"]);
      expect(heard.at(-1)).toStrictEqual(["stop"]);
    });
  });

  describe("Escape", () => {
    // base-ui's own Escape empties the field.
    it("puts the address back and hands the page the keyboard", async () => {
      const left = new Promise<void>((resolve) => {
        render(
          <AddressBar
            {...BAR}
            onLeave={() => {
              resolve();
            }}
          />,
        );
      });
      await userEvent.clear(address());
      await userEvent.type(address(), "half a typed add{Escape}");
      await left;

      expect(address()).toHaveValue("https://example.com");
    });
  });

  describe("a drop on the address", () => {
    const drop = (data: Readonly<Record<string, string>>) => {
      fireEvent.drop(address(), {
        dataTransfer: {
          getData: (type: string) => data[type] ?? "",
          types: Object.keys(data),
        },
      });
    };

    it("replaces the address with a dropped link, which Enter loads", async () => {
      const sent: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onNavigate={(url) => {
            sent.push(url);
          }}
        />,
      );

      drop({
        "text/plain": "https://docs.example.com/",
        "text/uri-list": "# a page\r\nhttps://docs.example.com/",
      });

      expect(address()).toHaveValue("https://docs.example.com/");
      expect(address()).toHaveFocus();
      expect(sent).toStrictEqual([]);
      await userEvent.keyboard("{Enter}");
      expect(sent).toStrictEqual(["https://docs.example.com/"]);
    });

    it("replaces the address with dropped words, on one line", () => {
      render(<AddressBar {...BAR} />);

      drop({ "text/plain": " wayland\n  protocols " });

      expect(address()).toHaveValue("wayland protocols");
    });

    it("leaves text dragged within the address to the field", () => {
      render(<AddressBar {...BAR} />);

      fireEvent.dragStart(address());
      drop({ "text/plain": "example" });
      expect(address()).toHaveValue("https://example.com");

      fireEvent.dragEnd(address());
      drop({ "text/plain": "example" });
      expect(address()).toHaveValue("example");
    });
  });

  it("goes back to showing the address when the window is sent somewhere else", async () => {
    const { rerender } = render(<AddressBar {...BAR} />);
    await userEvent.clear(address());
    await userEvent.type(address(), "half a typed add");

    rerender(<AddressBar {...BAR} address="https://docs.example.com" />);

    expect(address()).toHaveValue("https://docs.example.com");
  });

  // The indicator uses the browser's security state, not the URL scheme: an
  // `https://` page with an invalid certificate is not secure.
  it("carries the browser's verdict on the page it is showing", () => {
    render(
      <AddressBar
        {...BAR}
        address="https://expired.example.com"
        security={ConnectionSafety.Dangerous}
      />,
    );

    expect(control("Connection is not private")).toBeVisible();
  });

  describe("the zoom controls", () => {
    it("drives the zoom with each of its three", async () => {
      const calls: string[] = [];
      render(
        <AddressBar
          {...BAR}
          onZoomIn={() => {
            calls.push("in");
          }}
          onZoomOut={() => {
            calls.push("out");
          }}
          onZoomReset={() => {
            calls.push("reset");
          }}
          zoom={1.25}
        />,
      );

      await userEvent.click(control("Zoom in"));
      await userEvent.click(control("Zoom out"));
      await userEvent.click(control("125%"));

      expect(calls).toStrictEqual(["in", "out", "reset"]);
    });

    it("stays out of the way at 100%", () => {
      render(<AddressBar {...BAR} zoom={1} />);

      expect(screen.queryByRole("group", { name: "Zoom" })).toBeNull();
    });

    it("stays at 100% while the zoom popup hangs from it", () => {
      render(<AddressBar {...BAR} holdZoom zoom={1} />);

      expect(screen.getByRole("group", { name: "Zoom" })).toBeInTheDocument();
    });

    it("grays out zooming past either end", () => {
      const { rerender } = render(<AddressBar {...BAR} zoom={5} />);
      expect(control("Zoom in")).toBeDisabled();

      rerender(<AddressBar {...BAR} zoom={0.25} />);
      expect(control("Zoom out")).toBeDisabled();
    });
  });
});
