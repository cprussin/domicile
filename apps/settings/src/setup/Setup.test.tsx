import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setDefaultTimeout,
} from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "../App";
import { hostExtensions } from "../extensions";
import type { FakeHostState } from "../fake-host";
import { fakeHost } from "../fake-host";
import { PERMISSIONS } from "../host";

// As the App tests': each drives the whole app while CI runs everything else.
setDefaultTimeout(15_000);

const GERMAN = {
  xkb_layout: "de",
  xkb_model: "pc105",
  xkb_options: [],
  xkb_variant: "",
};

const CHROME = [
  { from: "Google Chrome", id: "chrome/Default", profile: "Me" },
  { from: "Google Chrome", id: "chrome/Work", profile: "Work" },
];

const state = (
  config: Record<string, unknown>,
  rest: Partial<FakeHostState> = {},
): FakeHostState => ({
  chosen: undefined,
  configExtensions: [],
  files: {
    config: {
      path: "/home/me/.config/domicile/domicile.json",
      text: JSON.stringify(config),
      writable: true,
    },
    evaluated: undefined,
    options: undefined,
    shell: undefined,
    systemKeyboard: GERMAN,
  },
  installed: [],
  media: { cameras: [], microphones: [] },
  siteData: [],
  sites: {
    defaults: Object.fromEntries(
      PERMISSIONS.map((permission) => [permission, "ask"]),
    ) as FakeHostState["sites"]["defaults"],
    sites: [],
  },
  ...rest,
});

/** The app as the desktop opens it for someone new, or `at` another page. */
const open = (initial: FakeHostState, at = "#setup") => {
  location.hash = at;
  const fake = fakeHost(initial);
  const closed = { times: 0 };
  render(
    <App
      extensions={hostExtensions(fake.host)}
      host={fake.host}
      onClose={() => {
        closed.times += 1;
      }}
    />,
  );
  return { ...fake, closed, user: userEvent.setup() };
};

const press = async (
  { user }: Pick<ReturnType<typeof open>, "user">,
  name: string,
) => {
  await user.click(await screen.findByRole("button", { name }));
};

const written = ({
  state: { files },
}: Pick<ReturnType<typeof open>, "state">) =>
  JSON.parse(files.config?.text ?? "null");

/** What the page asked of the browser's fullscreen. */
const fullscreen: string[] = [];

beforeEach(() => {
  fullscreen.length = 0;
  Object.assign(document.documentElement, {
    requestFullscreen: () => {
      fullscreen.push("request");
      return Promise.resolve();
    },
  });
  Object.assign(document, {
    exitFullscreen: () => {
      fullscreen.push("exit");
      return Promise.resolve();
    },
  });
  Object.defineProperty(document, "fullscreenElement", {
    configurable: true,
    get: () =>
      fullscreen.at(-1) === "request" ? document.documentElement : null,
  });
});

afterEach(() => {
  location.hash = "";
});

describe("Setup", () => {
  it("asks each question in turn, then starts the tour and closes", async () => {
    const app = open(state({}, { historySources: CHROME, tour: true }));
    expect(
      await screen.findByText(/^4 quick questions, then a one-minute tour/),
    ).toBeInTheDocument();
    await press(app, "Set it up");

    // Its layout is picked, and picking another writes it.
    expect(await screen.findByRole("radio", { name: "German" })).toBeChecked();
    await app.user.click(screen.getByRole("radio", { name: "English (US)" }));
    await waitFor(() => {
      expect(written(app)).toEqual({
        input: { keyboard: { xkb_layout: "us", xkb_model: "pc105" } },
      });
    });
    await press(app, "Next");

    await app.user.click(await screen.findByRole("radio", { name: "Light" }));
    await app.user.click(screen.getByRole("button", { name: "Violet" }));
    await waitFor(() => {
      expect(written(app).theme).toEqual({
        accent_color: "#8b5cf6",
        mode: "light",
      });
    });
    await press(app, "Next");

    await press(app, "Bring over Google Chrome's history");
    expect(
      await screen.findByText("2,000 visits brought over"),
    ).toBeInTheDocument();
    expect(app.imported).toEqual(["chrome/Default", "chrome/Work"]);
    await press(app, "Next");

    expect(
      await screen.findByRole("radio", { name: "After 15 minutes" }),
    ).toBeChecked();
    await press(app, "Next");
    await waitFor(() => {
      expect(app.closed.times).toBe(1);
    });
    expect(written(app).idle).toEqual({
      blank_after_seconds: 900,
      lock_after_seconds: 900,
    });
    expect(app.setupAsked.filter((asked) => asked !== "fill_screen")).toEqual([
      "finish",
      "tour",
    ]);
  });

  it("says which apps need signing in to again", async () => {
    const app = (name: string, can_run = true) => ({
      can_run,
      ids: [`${name}.desktop`],
      name,
    });
    open(
      state(
        { electron: { except: ["Zulip"] } },
        {
          electronApps: [
            app("Element"),
            app("Signal"),
            app("Zulip"),
            app("ChatGPT", false),
          ],
        },
      ),
    );
    expect(
      await screen.findByText(
        "Element and Signal will share the desktop's browser, so you'll need to sign in again the first time.",
      ),
    ).toBeVisible();
  });

  it("counts the apps to sign in to past the first few", async () => {
    open(
      state(
        {},
        {
          electronApps: ["Bruno", "Element", "Signal", "Slack"].map((name) => ({
            can_run: true,
            ids: [`${name}.desktop`],
            name,
          })),
        },
      ),
    );
    expect(
      await screen.findByText(/^Bruno, Element, and 2 more apps will share/u),
    ).toBeVisible();
  });

  it("skips to the desktop, changing nothing", async () => {
    const app = open(state({}, { tour: true }));
    await press(app, "Skip to my desktop");
    await waitFor(() => {
      expect(app.closed.times).toBe(1);
    });
    expect(app.setupAsked).toContain("finish");
    expect(app.setupAsked).not.toContain("tour");
    expect(app.writes).toEqual([]);
  });

  it("asks only what it can on this computer, and finishes without a tour", async () => {
    const app = open(state({}));
    expect(await screen.findByText(/^3 quick questions\./)).toBeInTheDocument();
    await press(app, "Set it up");
    await press(app, "Next");
    await press(app, "Next");
    expect(
      await screen.findByRole("heading", { name: "When should it lock?" }),
    ).toHaveFocus();
    await app.user.click(screen.getByRole("radio", { name: "Never" }));
    await press(app, "Finish");
    await waitFor(() => {
      expect(app.closed.times).toBe(1);
    });
    expect(app.writes).toEqual([]);
  });

  it("leaves a config it cannot write alone, and offers the tour", async () => {
    const readOnly = state({}, { tour: true });
    const app = open({
      ...readOnly,
      files: {
        ...readOnly.files,
        config: {
          path: "/nix/store/x/domicile.json",
          text: "{}",
          writable: false,
        },
      },
    });
    expect(
      await screen.findByText(/^Your config already sets this desktop up/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Set it up" })).toBeNull();
    await press(app, "Show me around");
    await waitFor(() => {
      expect(app.setupAsked).toEqual(
        expect.arrayContaining(["finish", "tour"]),
      );
    });
  });

  it("names a layout setup has no name for by its language", async () => {
    const initial = state({});
    const app = open({
      ...initial,
      files: {
        ...initial.files,
        systemKeyboard: { ...GERMAN, xkb_variant: "nodeadkeys" },
      },
    });
    await press(app, "Set it up");
    expect(
      await screen.findByRole("radio", { name: /^German \(nodeadkeys\)/ }),
    ).toBeChecked();
  });

  it("says when a browser's history did not come over", async () => {
    const app = open(
      state({}, { historySources: CHROME, refuse: "Chrome is open" }),
    );
    await press(app, "Set it up");
    await press(app, "Next");
    await press(app, "Next");
    await press(app, "Bring over Google Chrome's history");
    expect(await screen.findByText("Chrome is open")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Bring over Google Chrome's history",
      }),
    ).toBeEnabled();
  });

  describe("finished while history is brought over", () => {
    /** Setup on its last question, with an import still running. */
    const finish = async () => {
      const app = open(state({}, { historySources: CHROME.slice(0, 1) }));
      const importing = Promise.withResolvers<number>();
      app.host.importHistory = () => importing.promise;
      await press(app, "Set it up");
      await press(app, "Next");
      await press(app, "Next");
      await press(app, "Bring over Google Chrome's history");
      await press(app, "Next");
      await press(app, "Finish");
      return { ...app, importing };
    };

    it("closes once the history is here", async () => {
      const { closed, importing, setupAsked } = await finish();
      expect(screen.getByRole("button", { name: "Finish" })).toBeDisabled();
      expect(setupAsked).not.toContain("finish");
      importing.resolve(1);
      await waitFor(() => {
        expect(closed.times).toBe(1);
      });
    });

    it("stays to say why the history did not come over", async () => {
      const app = await finish();
      app.importing.reject(new Error("Chrome is open"));
      expect(await screen.findByText("Chrome is open")).toBeInTheDocument();
      expect(app.closed.times).toBe(0);
      await press(app, "Finish");
      await waitFor(() => {
        expect(app.closed.times).toBe(1);
      });
    });
  });

  it("runs again from Settings, on the answers it has, and comes back", async () => {
    const app = open(
      state({
        idle: { lock_after_seconds: 300 },
        input: { keyboard: { keymaps: [{ name: "a" }, { name: "b" }] } },
      }),
      "#advanced",
    );
    await press(app, "Run setup again");
    expect(fullscreen).toEqual(["request"]);
    // Someone with keymaps is not asked for one layout.
    expect(await screen.findByText(/^2 quick questions/)).toBeInTheDocument();
    await press(app, "Set it up");
    await press(app, "Next");
    expect(
      await screen.findByRole("radio", { name: "After 5 minutes" }),
    ).toBeChecked();
    await press(app, "Finish");
    expect(
      await screen.findByRole("button", { name: "Run setup again" }),
    ).toBeInTheDocument();
    expect(fullscreen).toEqual(["request", "exit"]);
    expect(app.closed.times).toBe(0);
    expect(app.writes).toEqual([]);
  });

  it("offers the tour from Settings on a shell that has one", async () => {
    const app = open(state({}, { tour: true }), "#advanced");
    await press(app, "Take the tour");
    expect(app.setupAsked).toEqual(["tour"]);
  });
});
