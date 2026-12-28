import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { WEBVIEW_PERMISSIONS } from "@domicile-desktop/sdk/webview-element";
import { choose as pick } from "@domicile-desktop/test-support/choose";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { HearFolders } from "./browser";
import type { Ask } from "./mount-page";
import { mountPage } from "./mount-page";

let root: HTMLElement;
let sent: unknown[][];
let hearFolders: HearFolders;
let show: Ask;
let showApp: Ask;
let showSite: Ask;

const ask = async (question: Record<string, unknown>) => {
  await act(async () => {
    show({
      everyday: [],
      firstUse: true,
      id: 1,
      name: "Harbor",
      permissions: [],
      shell: "harbor-shell@1.4.2",
      starting: false,
      ...question,
    });
    await Promise.resolve();
  });
};

const askForApp = async (kind: string, body: unknown, asker = "Call") => {
  await act(async () => {
    showApp({
      asker,
      request: { app_id: "org.example.Call", body, id: 5, kind },
      type: "ask_for_app",
    });
    await Promise.resolve();
  });
};

const askForSite = async (origin: string, ...permissions: string[]) => {
  await act(async () => {
    showSite({ id: 3, origin, permissions });
    await Promise.resolve();
  });
};

const heading = (name: string) => screen.getByRole("heading", { name });

const press = async (name: string) => {
  await userEvent.click(screen.getByRole("button", { name }));
};

const flip = async (name: string) => {
  await userEvent.click(screen.getByRole("switch", { name }));
};

const HOME = "/home/user";
const DISK: Readonly<Record<string, readonly string[]>> = {
  [`${HOME}/Pictures`]: ["Lake weekend/", "boat.jpg"],
  [HOME]: ["Pictures/", "notes.txt"],
};

const replyTo = ({ kind, path }: { kind: string; path: string }) => {
  const names = DISK[path];
  if (names === undefined || kind === "userDirs") {
    return { error: "not_found", kind: "failed", message: "Gone" };
  } else {
    return kind === "find"
      ? { kind: "found", path }
      : { kind: "listed", names };
  }
};

/** Answers what the page asks of folders, until it asks nothing more. */
const answerFolders = async () => {
  let answered = 0;
  for (;;) {
    const asked = sent.filter(([name]) => name === "folders");
    if (answered === asked.length) {
      return;
    }
    for (const [, args] of asked.slice(answered)) {
      const [id, ask] = args as [number, { kind: string; path: string }];
      await act(async () => {
        hearFolders(id, replyTo(ask));
        await Promise.resolve();
      });
    }
    answered = asked.length;
    await act(async () => {
      await new Promise((done) => {
        setTimeout(done, 0);
      });
    });
  }
};

const askForSiteFiles = async (
  origin: string,
  files: Record<string, unknown> = {},
) => {
  await act(async () => {
    showSite({
      files: {
        accept: [],
        folder: "",
        home: HOME,
        mode: "open",
        suggestedName: "",
        ...files,
      },
      id: 3,
      origin,
    });
    await Promise.resolve();
  });
  await answerFolders();
};

const askPrompt = async (
  prompt: Record<string, unknown>,
  origin = "https://example.com/",
) => {
  await act(async () => {
    showSite({
      id: 3,
      origin,
      prompt: { details: [], pin: "", subject: "", ...prompt },
    });
    await Promise.resolve();
  });
};

const askForDevice = async (devices?: readonly unknown[]) => {
  await act(async () => {
    showSite({
      device: {
        devices,
        title: "wallet.example wants to connect to a HID device",
      },
      id: 3,
      origin: "https://wallet.example/",
    });
    await Promise.resolve();
  });
};

const askToOpenLink = async (origin: string, mayRemember: boolean) => {
  await act(async () => {
    showSite({
      id: 3,
      link: { mayRemember, url: "zoommtg://zoom.us/join?confno=1" },
      origin,
    });
    await Promise.resolve();
  });
};

const askToSignIn = async (
  origin: string,
  signIn: { proxy: boolean; secure: boolean },
) => {
  await act(async () => {
    showSite({ id: 3, origin, signIn });
    await Promise.resolve();
  });
};

const ADA = {
  identifier: "ada@idp.example",
  name: "Ada Lovelace",
  picture: "",
  provider: 0,
  shared: ["name", "email"],
};

const askIdentity = async (step: Record<string, unknown>) => {
  await act(async () => {
    showSite({
      id: 3,
      identity: {
        accounts: [],
        frameSite: "",
        hasDetails: false,
        providers: [{ addAccount: true, name: "idp.example" }],
        purpose: "sign-in",
        site: "news.example",
        ...step,
      },
      origin: "https://news.example/",
    });
    await Promise.resolve();
  });
};

beforeEach(() => {
  root = document.createElement("div");
  document.body.append(root);
  sent = [];
  act(() => {
    mountPage(root, {
      listenForApps: (each) => {
        showApp = each;
      },
      listenForFolders: (hear) => {
        hearFolders = hear;
      },
      listenForShells: (each) => {
        show = each;
      },
      listenForSites: (each) => {
        showSite = each;
      },
      send: (...message) => {
        sent.push(message);
      },
    });
  });
});

afterEach(() => {
  root.remove();
});

describe(mountPage, () => {
  it("says it is ready, then that it drew the question", async () => {
    expect(sent).toEqual([["ready"]]);
    await ask({});
    expect(sent).toEqual([["ready"], ["drew"]]);
  });

  it("draws nothing for a question it can't read", async () => {
    await expect(ask({ permissions: [{ permission: "fly" }] })).rejects.toThrow(
      "no permission this page can ask for",
    );
    expect(sent).toEqual([["ready"]]);
  });

  describe("about a shell that was taken down", () => {
    const takenDown = "Version 3.1.0 sends what you copy to a server.";

    it("says why, and switches to Manganese", async () => {
      await ask({ firstUse: false, takenDown });
      expect(
        screen.getByText("because Harbor was taken down"),
      ).toBeInTheDocument();
      expect(heading("Stop using Harbor?")).toBeInTheDocument();
      expect(screen.getByText(takenDown)).toBeInTheDocument();
      await press("Switch to Manganese");
      expect(sent.at(-1)).toEqual(["answer", [1, "agreed", []]]);
    });

    it("lets the user keep using it", async () => {
      await ask({ firstUse: false, takenDown });
      await press("Keep using it");
      expect(sent.at(-1)).toEqual(["answer", [1, "declined"]]);
    });
  });

  describe("about a shell that has not run", () => {
    const permissions = [
      { permission: "screen", reason: "For the Record button" },
      { permission: "programs" },
    ];

    it("says who is asking, about what, and where it comes from", async () => {
      await ask({ permissions });
      expect(screen.getByText("Domicile is asking")).toBeInTheDocument();
      expect(
        screen.getByText("about Harbor, a shell you haven't used before"),
      ).toBeInTheDocument();
      expect(screen.getByText("From harbor-shell@1.4.2")).toBeInTheDocument();
    });

    it("says who published it, or that nobody can tell", async () => {
      await ask({
        publisher: { repository: "https://github.com/harborline/harbor-shell" },
      });
      expect(
        screen.getByText("Published by github.com/harborline/harbor-shell"),
      ).toBeInTheDocument();
      await ask({ id: 2, publisher: {} });
      expect(
        screen.getByText(/^Nobody can tell who published this/),
      ).toBeInTheDocument();
      await ask({ id: 3 });
      expect(screen.queryByText(/publishe/i)).not.toBeInTheDocument();
    });

    it("starts every switch off, and allows nothing if they stay so", async () => {
      await ask({ permissions });
      for (const toggle of screen.getAllByRole("switch")) {
        expect(toggle).not.toBeChecked();
      }
      await press("Use Harbor");
      expect(sent.at(-1)).toEqual(["answer", [1, "agreed", []]]);
    });

    it("allows what the user switched on", async () => {
      await ask({ permissions });
      await flip("See your screen");
      await flip("Run any program");
      await flip("Run any program");
      await press("Allow 1 and use Harbor");
      expect(sent.at(-1)).toEqual(["answer", [1, "agreed", ["screen"]]]);
    });

    it("lets the user keep their desktop", async () => {
      await ask({ permissions });
      await press("Keep my desktop");
      expect(sent.at(-1)).toEqual(["answer", [1, "declined"]]);
    });

    it("offers Domicile's desktop when there is none to keep", async () => {
      await ask({ starting: true });
      await press("Use Domicile's desktop");
      expect(sent.at(-1)).toEqual(["answer", [1, "declined"]]);
    });

    it("answers once", async () => {
      await ask({ permissions });
      await press("Use Harbor");
      expect(screen.getByRole("button", { name: "Use Harbor" })).toBeDisabled();
      expect(
        screen.getByRole("button", { name: "Keep my desktop" }),
      ).toBeDisabled();
    });

    it("tells of what running it allows, once unfolded", async () => {
      await ask({ everyday: ["sound", "search-files"], permissions });
      const fold = screen.getByRole("button", {
        name: "Allowed automatically (2)",
      });
      expect(screen.queryAllByRole("listitem")).toEqual([]);
      await userEvent.click(fold);
      // What reaches the user's own things comes first.
      expect(
        screen.getAllByRole("listitem").map(({ textContent }) => textContent),
      ).toEqual([
        expect.stringContaining("Find your files"),
        expect.stringContaining("Control sound"),
      ]);
      await press("Use Harbor");
      expect(sent.at(-1)).toEqual(["answer", [1, "agreed", []]]);
    });

    it("folds the next shell's list again", async () => {
      await ask({ everyday: ["sound"] });
      await press("Allowed automatically (1)");
      await ask({ everyday: ["sound"], id: 2, name: "Tidepool" });
      expect(screen.queryAllByRole("listitem")).toEqual([]);
    });

    it("tells of nothing when the shell lists nothing everyday", async () => {
      await ask({ permissions });
      expect(screen.queryByText(/automatically/)).not.toBeInTheDocument();
    });

    it("starts the next shell's switches off", async () => {
      await ask({ permissions });
      await flip("See your screen");
      await ask({ id: 2, name: "Tidepool", permissions });
      expect(
        screen.getByRole("switch", { name: "See your screen" }),
      ).not.toBeChecked();
      expect(sent.filter(([message]) => message === "drew")).toHaveLength(2);
    });
  });

  describe("about something a running shell wants", () => {
    const more = {
      firstUse: false,
      id: 3,
      permissions: [{ permission: "screen", reason: "For the Record button" }],
    };

    it("asks about that alone, with the shell's reason", async () => {
      await ask(more);
      expect(
        screen.getByRole("heading", { name: "Let Harbor see your screen?" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Harbor says: “For the Record button”"),
      ).toBeInTheDocument();
    });

    it("answers yes with the permission", async () => {
      await ask(more);
      await press("Allow");
      expect(sent.at(-1)).toEqual(["answer", [3, "agreed", ["screen"]]]);
    });

    it("asks about one website, and answers with it", async () => {
      const permission = "signed-in-pages https://mail.google.com";
      await ask({ ...more, permissions: [{ permission }] });
      expect(
        screen.getByRole("heading", {
          name: "Let Harbor use mail.google.com as you?",
        }),
      ).toBeInTheDocument();
      await press("Allow");
      expect(sent.at(-1)).toEqual(["answer", [3, "agreed", [permission]]]);
    });

    it("answers no", async () => {
      await ask(more);
      await press("Don't allow");
      expect(sent.at(-1)).toEqual(["answer", [3, "declined"]]);
    });
  });

  describe("for an application", () => {
    const devices = { keyboard: true, pointer: true, touchscreen: false };

    it("says who wants something, and answers yes", async () => {
      await askForApp("usb", {
        devices: [
          { id: "1", product: "Key", vendor: "Yubico", writable: true },
        ],
      });
      expect(screen.getByText("because Call needs your OK")).toBeVisible();
      expect(heading("Let Call use this USB device?")).toBeVisible();
      expect(screen.getByText("Yubico Key")).toBeVisible();
      expect(sent.at(-1)).toEqual(["drew"]);
      await press("Allow");
      expect(sent.at(-1)).toEqual(["answer", [5, { kind: "access" }]]);
      expect(screen.getByRole("button", { name: "Allow" })).toBeDisabled();
    });

    it("answers no", async () => {
      await askForApp("input_capture", { devices });
      expect(heading("Let Call take your keyboard and mouse?")).toBeVisible();
      await press("Don't allow");
      expect(sent.at(-1)).toEqual(["answer", [5, { kind: "canceled" }]]);
    });

    it("asks in the application's words", async () => {
      await askForApp("access", {
        body: "",
        deny_label: "Not now",
        destructive: false,
        grant_label: "Turn on",
        subtitle: "Call wants your camera.",
        title: "Turn on the\u202E camera?",
      });
      expect(heading("Turn on the camera?")).toBeVisible();
      expect(screen.getByText("Call wants your camera.")).toBeVisible();
      expect(screen.getByRole("button", { name: "Not now" })).toBeVisible();
      await press("Turn on");
      expect(sent.at(-1)).toEqual(["answer", [5, { kind: "access" }]]);
    });

    it("names what it would share about the user", async () => {
      await askForApp("account", { name: "Ada", reason: "To greet you" });
      expect(heading("Share your name with Call?")).toBeVisible();
      expect(
        screen.getByText("In its own words: “To greet you”"),
      ).toBeVisible();
      await press("Don't share");
      expect(sent.at(-1)).toEqual(["answer", [5, { kind: "canceled" }]]);
    });

    it("hands over the devices asked for, and the clipboard", async () => {
      await askForApp("remote_desktop", { clipboard: true, devices });
      expect(heading("Let Call control your computer?")).toBeVisible();
      await press("Allow");
      expect(sent.at(-1)).toEqual([
        "answer",
        [5, { clipboard: true, devices, kind: "remote_desktop" }],
      ]);
    });

    it("asks for an application with no name", async () => {
      await askForApp("remote_desktop", { clipboard: true, devices }, "");
      expect(heading("Let an app control your computer?")).toBeVisible();
    });

    describe("that is an agent", () => {
      const notes = {
        app: "org.example.Notes",
        id: "w1",
        kind: "native",
        title: "Boat trip",
      };
      const page = { id: "w2", kind: "browser", title: "" };
      const agent = { agent: "Codex", windows: [notes, page] };
      const pick = async (name: RegExp) => {
        await userEvent.click(screen.getByRole("radio", { name }));
      };
      const check = async (name: RegExp) => {
        await userEvent.click(screen.getByRole("checkbox", { name }));
      };

      it("starts on everything, and says what that hands over", async () => {
        await askForApp("agent", agent);
        expect(
          screen.getByText("because Codex wants to use your desktop"),
        ).toBeVisible();
        expect(heading("Let Codex use your desktop?")).toBeVisible();
        expect(screen.getByRole("radio", { name: /Everything/ })).toBeChecked();
        expect(
          screen.getByText("This hands Codex your computer"),
        ).toBeVisible();
        await press("Allow everything");
        expect(sent.at(-1)).toEqual([
          "answer",
          [5, { kind: "agent", reach: { type: "desk" }, remember: false }],
        ]);
      });

      it("allows only the windows the user picks", async () => {
        await askForApp("agent", agent);
        await pick(/Only windows you pick/);
        expect(screen.getByRole("button", { name: "Allow" })).toBeDisabled();
        await check(/Boat trip/);
        await check(/Untitled window/);
        expect(
          screen.getByRole("button", { name: "Allow 2 windows" }),
        ).toBeEnabled();
        await check(/Untitled window/);
        await press("Allow 1 window");
        expect(sent.at(-1)).toEqual([
          "answer",
          [
            5,
            {
              kind: "agent",
              reach: { type: "windows", windows: [notes] },
              remember: false,
            },
          ],
        ]);
      });

      it("names the application of each window", async () => {
        await act(async () => {
          showApp({
            apps: { "org.example.Notes": "Notes" },
            request: { app_id: "", body: agent, id: 5, kind: "agent" },
          });
          await Promise.resolve();
        });
        await pick(/Only windows you pick/);
        expect(screen.getByText("Notes")).toBeVisible();
        expect(screen.getByText("Browser")).toBeVisible();
      });

      it("starts a change from what the agent has", async () => {
        await askForApp("agent", {
          ...agent,
          current: { type: "windows", windows: [notes] },
        });
        expect(heading("Change what Codex can use?")).toBeVisible();
        expect(
          screen.getByRole("button", { name: "Allow 1 window" }),
        ).toBeEnabled();
        await press("Keep it as it is");
        expect(sent.at(-1)).toEqual(["answer", [5, { kind: "canceled" }]]);
      });

      it("keeps a remembered agent remembered", async () => {
        await askForApp("agent", {
          ...agent,
          current: { type: "desk" },
          remembered: true,
        });
        await press("Allow everything");
        expect(sent.at(-1)).toEqual([
          "answer",
          [5, { kind: "agent", reach: { type: "desk" }, remember: true }],
        ]);
      });
    });

    describe("that records the screen", () => {
      const monitor = {
        pick: { name: "DP-1", type: "monitor" },
        picture: "data:image/png;base64,AA==",
        title: "Dell U2720Q",
      };
      const notes = {
        app: "Notes",
        pick: { id: "app-3", type: "window" },
        title: "Boat trip",
      };
      const page = {
        pick: { id: "7", title: "", type: "browser_window" },
        title: "",
      };
      const share = async (
        offers: unknown[],
        { appId = "org.example.Call", multiple = false } = {},
      ) => {
        await act(async () => {
          showApp({
            asker: "Call",
            offers,
            request: {
              app_id: appId,
              body: { multiple },
              id: 5,
              kind: "screen_cast",
            },
          });
          await Promise.resolve();
        });
      };

      it("shares the one the user picks, with none picked at first", async () => {
        await share([monitor, notes, page]);
        expect(
          screen.getByText("because Call wants to show your screen"),
        ).toBeVisible();
        expect(heading("What should Call see?")).toBeVisible();
        expect(screen.getByRole("button", { name: "Share" })).toBeDisabled();
        await userEvent.click(
          screen.getByRole("radio", { name: /Whole screen/ }),
        );
        expect(
          screen.getByRole("button", { name: "Share whole screen" }),
        ).toBeEnabled();
        await userEvent.click(screen.getByRole("radio", { name: /Boat trip/ }));
        await press("Share Boat trip");
        expect(sent.at(-1)).toEqual([
          "answer",
          [5, { kind: "screen_cast", sources: [notes.pick] }],
        ]);
      });

      it("shares several when the application takes them", async () => {
        await share([monitor, notes, page], { multiple: true });
        for (const name of [/Whole screen/, /Boat trip/, /Untitled window/]) {
          await userEvent.click(screen.getByRole("checkbox", { name }));
        }
        await userEvent.click(
          screen.getByRole("checkbox", { name: /Whole screen/ }),
        );
        await press("Share 2 of these");
        expect(sent.at(-1)).toEqual([
          "answer",
          [5, { kind: "screen_cast", sources: [notes.pick, page.pick] }],
        ]);
      });

      it("tells two screens apart by name", async () => {
        await share([
          monitor,
          { pick: { name: "DP-2", type: "monitor" }, title: "DP-2" },
        ]);
        expect(screen.getByRole("radio", { name: /Dell/ })).toBeVisible();
        expect(screen.getByRole("radio", { name: /DP-2/ })).toBeVisible();
      });

      it("cuts a long name to fit the button", async () => {
        await share([{ ...notes, title: "A boat trip around the lake" }]);
        await userEvent.click(screen.getByRole("radio", { name: /A boat/ }));
        expect(
          screen.getByRole("button", { name: "Share A boat trip aro…" }),
        ).toBeEnabled();
      });

      it("asks what the shell's own recording shows", async () => {
        await share([monitor], { appId: "domicile:shell" });
        expect(heading("What should the recording show?")).toBeVisible();
        await press("Don't record");
        expect(sent.at(-1)).toEqual(["answer", [5, { kind: "canceled" }]]);
      });

      it("says so when nothing is open", async () => {
        await share([]);
        expect(screen.getByText("Nothing is open to pick.")).toBeVisible();
      });
    });

    describe("that wants files", () => {
      const choose = async (body: Record<string, unknown> = {}) => {
        await askForApp("file_chooser", {
          choices: [],
          directory: false,
          files: [],
          filters: [],
          home: HOME,
          mode: "open",
          multiple: false,
          title: "",
          ...body,
        });
        await answerFolders();
      };

      const askForFolder = async (reason: string) => {
        await act(async () => {
          showApp({
            asker: "Harbor",
            for_a_shell: true,
            request: {
              app_id: "github:harbor/shell",
              body: {
                choices: [],
                directory: true,
                files: [],
                filters: [],
                home: HOME,
                mode: "open",
                multiple: false,
                title: reason,
              },
              id: 5,
              kind: "file_chooser",
            },
          });
          await Promise.resolve();
        });
        await answerFolders();
      };

      it("says who wants a file, and hands over the one picked", async () => {
        await choose({ title: "Attach something" });
        expect(
          screen.getByText("because Call wants to open a file"),
        ).toBeVisible();
        expect(heading("Pick a file for Call")).toBeVisible();
        expect(
          screen.getByText("In its own words: “Attach something”"),
        ).toBeVisible();
        await userEvent.click(screen.getByRole("option", { name: /notes/ }));
        await press("Open");
        expect(sent.at(-1)).toEqual([
          "answer",
          [
            5,
            { choices: {}, kind: "file_chooser", paths: [`${HOME}/notes.txt`] },
          ],
        ]);
      });

      it("takes the keyboard", async () => {
        await choose();
        expect(screen.getByRole("combobox")).toHaveFocus();
      });

      it("lists the user's own folders", async () => {
        await choose();
        await press("Pictures");
        await answerFolders();
        expect(screen.getByRole("option", { name: /boat/ })).toBeVisible();
      });

      it("picks a folder", async () => {
        await choose({ current_folder: `${HOME}/Pictures`, directory: true });
        expect(heading("Pick a folder for Call")).toBeVisible();
        await press("Choose");
        expect(sent.at(-1)).toEqual([
          "answer",
          [
            5,
            { choices: {}, kind: "file_chooser", paths: [`${HOME}/Pictures`] },
          ],
        ]);
      });

      it("saves under a name, with the application's own questions", async () => {
        await choose({
          choices: [
            {
              id: "copy",
              initial: "false",
              label: "Keep a copy",
              options: [],
            },
          ],
          current_name: "trip.txt",
          mode: "save",
        });
        expect(heading("Save a file from Call")).toBeVisible();
        expect(
          screen.getByRole("combobox", { name: "Keep a copy" }),
        ).toBeVisible();
        await press("Save");
        expect(sent.at(-1)).toEqual([
          "answer",
          [
            5,
            {
              choices: { copy: "false" },
              kind: "file_chooser",
              paths: [`${HOME}/trip.txt`],
            },
          ],
        ]);
      });

      it("drops the marks GTK puts before an access key", async () => {
        await choose({
          accept_label: "_Import",
          choices: [
            {
              id: "mode",
              initial: "a",
              label: "_Scan__mode",
              options: [{ id: "a", label: "_All pages" }],
            },
          ],
        });
        expect(screen.getByRole("button", { name: "Import" })).toBeVisible();
        expect(
          screen.getByRole("combobox", { name: "Scan_mode" }),
        ).toHaveTextContent("All pages");
      });

      it("lets a shell see a folder the user picks", async () => {
        await askForFolder("Pictures for your desktop");
        expect(
          screen.getByText("because Harbor wants to see a folder"),
        ).toBeVisible();
        expect(heading("Pick a folder for Harbor")).toBeVisible();
        expect(
          screen.getByText("Harbor says: “Pictures for your desktop”"),
        ).toBeVisible();
        expect(screen.getByText(/github:harbor\/shell/)).toBeVisible();
        expect(
          screen.getByRole("button", { name: "Use this folder" }),
        ).toBeDisabled();
        await press("Pictures");
        await answerFolders();
        await press("Use Pictures");
        expect(sent.at(-1)).toEqual([
          "answer",
          [
            5,
            { choices: {}, kind: "file_chooser", paths: [`${HOME}/Pictures`] },
          ],
        ]);
      });

      it("keeps folders from a shell", async () => {
        await askForFolder("");
        expect(screen.queryByText(/says/)).toBeNull();
        await press("Don't allow");
        expect(sent.at(-1)).toEqual(["answer", [5, { kind: "canceled" }]]);
      });

      it("says when a folder can't be read", async () => {
        await choose({ current_folder: "/root" });
        expect(screen.queryByRole("option", { name: /notes/ })).toBeNull();
        await press("Cancel");
        expect(sent.at(-1)).toEqual(["answer", [5, { kind: "canceled" }]]);
      });
    });

    it("draws nothing for what it has no dialog for", async () => {
      await expect(askForApp("print", {})).rejects.toThrow();
      expect(sent).toEqual([["ready"]]);
    });
  });

  describe("for a website", () => {
    it("asks for everything it wants at once", async () => {
      await askForSite("https://meet.example.com/", "camera", "microphone");
      expect(
        screen.getByRole("heading", {
          name: "Let meet.example.com use your camera and microphone?",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "It could see and hear you whenever its page is open.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText("because a website wants your camera and microphone"),
      ).toBeInTheDocument();
    });

    it("allows it", async () => {
      await askForSite("https://maps.example.com/", "location");
      await press("Allow");
      expect(sent.at(-1)).toEqual(["answer", [3, "allow"]]);
    });

    it("denies it", async () => {
      await askForSite("https://news.example.com/", "notifications");
      await press("Don't allow");
      expect(sent.at(-1)).toEqual(["answer", [3, "deny"]]);
    });

    it("asks in words of its own for each permission", async () => {
      for (const permission of WEBVIEW_PERMISSIONS) {
        await askForSite("https://example.com/", permission);
        expect(
          screen.getByRole("heading", { name: /^Let example\.com .+\?$/ }),
        ).toBeInTheDocument();
      }
    });

    it("shows the whole address of a site that anyone could pose as", async () => {
      await askForSite("http://example.com:8080/", "location");
      expect(
        screen.getByRole("heading", {
          name: "Let http://example.com:8080 see where you are?",
        }),
      ).toBeInTheDocument();
    });

    it("says an extension is one", async () => {
      await askForSite("chrome-extension://abcdefgh/", "clipboard");
      expect(
        screen.getByRole("heading", {
          name: "Let an extension see what you copied?",
        }),
      ).toBeInTheDocument();
    });

    it("hands over the files the user picks", async () => {
      await askForSiteFiles("https://mail.example.com/", {
        mode: "open-multiple",
      });
      expect(
        screen.getByText("because a website wants some files"),
      ).toBeVisible();
      expect(heading("Pick files for mail.example.com")).toBeVisible();
      await userEvent.click(screen.getByRole("option", { name: /notes/ }));
      await press("Open");
      expect(sent.at(-1)).toEqual(["answer", [3, [`${HOME}/notes.txt`]]]);
    });

    it("lets the user switch between the kinds of file it names", async () => {
      await askForSiteFiles("https://example.com/", {
        types: [
          { extensions: ["png"], name: "Pictures" },
          { extensions: [], name: "All files" },
        ],
      });
      expect(screen.queryByRole("option", { name: /notes/ })).toBeNull();
      await pick(userEvent, "File type", "All files");
      expect(screen.getByRole("option", { name: /notes/ })).toBeVisible();
    });

    it("saves a download where the user says", async () => {
      await askForSiteFiles("https://example.com/", {
        folder: `${HOME}/Pictures`,
        mode: "save",
        suggestedName: "lake.jpg",
      });
      expect(heading("Save a file from example.com")).toBeVisible();
      await press("Save");
      expect(sent.at(-1)).toEqual([
        "answer",
        [3, [`${HOME}/Pictures/lake.jpg`]],
      ]);
    });

    it("gives it nothing when the user cancels", async () => {
      await askForSiteFiles("", { mode: "open-folder" });
      expect(heading("Pick a folder for a website")).toBeVisible();
      await press("Cancel");
      expect(sent.at(-1)).toEqual(["answer", [3, "cancel"]]);
    });

    it.each([
      ["domicile://notes/", "an app"],
      ["file:///", "a page on your computer"],
    ])("says who %s is", async (origin, who) => {
      await askForSiteFiles(origin);
      expect(heading(`Pick a file for ${who}`)).toBeVisible();
      expect(screen.getByText(`because ${who} wants a file`)).toBeVisible();
    });

    it("signs in with the certificate the user picks", async () => {
      await askPrompt({
        details: ["Ada\nExample CA", "Ada (work)\nWork CA"],
        kind: "client-certificate",
      });
      expect(screen.getByText("because a website needs your OK")).toBeVisible();
      expect(heading("Choose a certificate")).toBeVisible();
      expect(screen.getByText("Issued by Work CA")).toBeVisible();
      await userEvent.click(screen.getByText("Ada (work)"));
      await press("Sign in");
      expect(sent.at(-1)).toEqual(["answer", [3, "allow", 1, ""]]);
    });

    it("takes the keyboard for a device's PIN", async () => {
      await askPrompt({ kind: "bluetooth-pin", subject: "Keyboard K380" });
      await userEvent.keyboard("0000{Enter}");
      expect(sent.at(-1)).toEqual(["answer", [3, "allow", 0, "0000"]]);
    });

    it("says what an extension could do", async () => {
      await askPrompt({
        details: ["Read your browsing\u202E history"],
        kind: "extension-install",
        subject: "Dark\u200B Reader",
      });
      expect(
        screen.getByText("because an extension needs your OK"),
      ).toBeVisible();
      expect(heading("Add Dark Reader?")).toBeVisible();
      expect(screen.getByText("Read your browsing history")).toBeVisible();
      await press("Cancel");
      expect(sent.at(-1)).toEqual(["answer", [3, "deny"]]);
    });

    it("connects the device the user picks, as devices come and go", async () => {
      await askForDevice();
      expect(
        screen.getByText("because a website wants to use a device"),
      ).toBeVisible();
      expect(
        heading("wallet.example wants to connect to a HID device"),
      ).toBeVisible();
      expect(screen.getByText("Looking for devices…")).toBeVisible();

      await askForDevice([{ id: 1, name: "Keyboard" }]);
      await userEvent.click(screen.getByRole("radio", { name: "Keyboard" }));
      await askForDevice([
        { id: 1, name: "Keyboard" },
        { id: 2, name: "Nano X" },
      ]);
      expect(screen.getByRole("radio", { name: "Keyboard" })).toBeChecked();

      await askForDevice([{ id: 2, name: "Nano X" }]);
      expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
      await userEvent.click(screen.getByRole("radio", { name: "Nano X" }));
      await press("Connect");
      // Drawn once: the screen is up from then on.
      expect(sent).toEqual([
        ["ready"],
        ["drew"],
        ["answer", [3, "allow", 2, ""]],
      ]);
    });

    it("gives a website no device when the user cancels", async () => {
      await askForDevice([]);
      expect(screen.getByText("No devices found")).toBeVisible();
      await press("Cancel");
      expect(sent.at(-1)).toEqual(["answer", [3, "deny"]]);
    });

    it("opens a link in its app, this time or from now on", async () => {
      await askToOpenLink("https://zoom.us/", true);
      expect(
        screen.getByText("because a website wants to open an app"),
      ).toBeVisible();
      expect(heading("Let zoom.us open an app?")).toBeVisible();
      expect(screen.getByText("zoommtg://zoom.us/join?confno=1")).toBeVisible();
      const always = screen.getByRole("switch", {
        name: "Always let zoom.us open zoommtg links",
      });
      expect(always).not.toBeChecked();
      await userEvent.click(always);
      await press("Open");
      expect(sent.at(-1)).toEqual(["answer", [3, "allow", 1, ""]]);
    });

    it("offers no more than once to a site that may not be trusted", async () => {
      await askToOpenLink("", false);
      expect(heading("Let a website open an app?")).toBeVisible();
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
      await press("Open");
      expect(sent.at(-1)).toEqual(["answer", [3, "allow", 0, ""]]);
    });

    it("opens nothing when the user says no", async () => {
      await askToOpenLink("https://zoom.us/", true);
      await press("Don't open");
      expect(sent.at(-1)).toEqual(["answer", [3, "deny"]]);
    });

    it("signs in with the name and password the user types", async () => {
      await askToSignIn("https://router.example/", {
        proxy: false,
        secure: true,
      });
      expect(
        screen.getByText("because a website wants a password"),
      ).toBeVisible();
      expect(heading("Sign in to router.example")).toBeVisible();
      expect(screen.queryByText(/Others on your network/)).toBeNull();
      // Its first field has the keyboard.
      await userEvent.keyboard("ada{Tab}hunter2{Enter}");
      expect(sent.at(-1)).toEqual(["answer", [3, "allow", "ada", "hunter2"]]);
    });

    it("warns when the network could read the password", async () => {
      await askToSignIn("http://proxy.example:3128/", {
        proxy: true,
        secure: false,
      });
      expect(heading("Sign in to your network's proxy")).toBeVisible();
      expect(
        screen.getByText(
          "The proxy at http://proxy.example:3128 needs a username and password.",
        ),
      ).toBeVisible();
      expect(screen.getByText(/Others on your network/)).toBeVisible();
      await press("Cancel");
      expect(sent.at(-1)).toEqual(["answer", [3, "deny"]]);
    });

    it("signs in with a lone account in one press", async () => {
      await askIdentity({ accounts: [ADA], step: "accounts" });
      expect(
        screen.getByText("because a website wants to sign you in"),
      ).toBeVisible();
      expect(heading("Sign in to news.example with idp.example")).toBeVisible();
      expect(
        screen.getByText(
          "To continue, idp.example will share your name and email address with this site.",
        ),
      ).toBeVisible();
      await press("Continue as Ada");
      expect(sent.at(-1)).toEqual(["answer", [3, "choose", 0]]);
    });

    it("signs in with the account the user picks", async () => {
      await askIdentity({
        accounts: [
          ADA,
          { ...ADA, identifier: "ada@work.example", name: "Work", shared: [] },
        ],
        step: "accounts",
      });
      expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
      await userEvent.click(
        screen.getByRole("radio", { name: /ada@work.example/ }),
      );
      await press("Continue as Work");
      expect(sent.at(-1)).toEqual(["answer", [3, "choose", 1]]);
    });

    it("goes to the provider for another account", async () => {
      await askIdentity({
        accounts: [ADA],
        frameSite: "widget.example",
        step: "accounts",
      });
      expect(
        screen.getByText("A part of the page from widget.example is asking."),
      ).toBeVisible();
      await press("Use another account");
      expect(sent.at(-1)).toEqual(["answer", [3, "sign-in-to-provider", 0]]);
    });

    it("goes to the provider the user is signed out of", async () => {
      await askIdentity({ step: "signed-out" });
      expect(
        screen.getByText(/You're not signed in to idp.example/),
      ).toBeVisible();
      await press("Go to idp.example");
      expect(sent.at(-1)).toEqual(["answer", [3, "sign-in-to-provider", 0]]);
    });

    it("says the provider refused", async () => {
      await askIdentity({ hasDetails: true, step: "error" });
      expect(heading("Can't sign in with idp.example")).toBeVisible();
      await press("More details");
      expect(sent.at(-1)).toEqual(["answer", [3, "more-details", 0]]);
    });

    it("closes a refusal with no more to say", async () => {
      await askIdentity({ step: "error" });
      await press("Close");
      expect(sent.at(-1)).toEqual(["answer", [3, "dismiss", 0]]);
    });

    it("draws nothing for a step that asks nothing", async () => {
      await expect(askIdentity({ step: "verifying" })).rejects.toThrow();
      expect(sent).toEqual([["ready"]]);
    });

    it("draws nothing for a prompt that is the shell's to ask", async () => {
      await expect(askPrompt({ kind: "resend-form" })).rejects.toThrow();
      expect(sent).toEqual([["ready"]]);
    });

    it("draws nothing for a permission it can't read", async () => {
      await expect(askForSite("https://example.com/", "fly")).rejects.toThrow();
      expect(sent).toEqual([["ready"]]);
    });
  });
});
