import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Ask } from "./mount-page";
import { mountPage } from "./mount-page";

let root: HTMLElement;
let sent: unknown[][];
let show: Ask;
let showApp: Ask;

const ask = async (question: Record<string, unknown>) => {
  await act(async () => {
    show({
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

const press = async (name: string) => {
  await userEvent.click(screen.getByRole("button", { name }));
};

const flip = async (name: string) => {
  await userEvent.click(screen.getByRole("switch", { name }));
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
      listenForShells: (each) => {
        show = each;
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

    it("answers no", async () => {
      await ask(more);
      await press("Don't allow");
      expect(sent.at(-1)).toEqual(["answer", [3, "declined"]]);
    });
  });

  describe("for an application", () => {
    const heading = (name: string) => screen.getByRole("heading", { name });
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
      await askForApp("wallpaper", { path: "/a.png", set_on: "both" }, "");
      expect(
        heading("Let an app change your wallpaper and lock screen picture?"),
      ).toBeVisible();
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

    it("draws nothing for what it has no dialog for", async () => {
      await expect(askForApp("print", {})).rejects.toThrow();
      expect(sent).toEqual([["ready"]]);
    });
  });
});
