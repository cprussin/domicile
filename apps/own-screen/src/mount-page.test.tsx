import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Ask } from "./mount-page";
import { mountPage } from "./mount-page";

let root: HTMLElement;
let sent: unknown[][];
let show: Ask;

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
      listen: (each) => {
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
});
