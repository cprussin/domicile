import { describe, expect, it } from "bun:test";
import type { Seat } from "@domicile-desktop/sdk/desktop/seats";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { Captured, Capturing } from "@domicile-desktop/sdk/portal";
import { restOn } from "@domicile-desktop/test-support/rest-on";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Agents } from "./Agents";

/** The time the panel reads as now, so "just now" can't age while it runs. */
const NOW = Date.parse("2026-11-27T12:00:00Z");
const clock = () => NOW;

/** The compositor says what is captured now. */
const captures = (fake: FakeDesktop, ...capturing: Capturing[]) => {
  act(() => {
    fake.set({ portals: { capturing } });
  });
};

/** The same, on a desk that gives agents full control. */
const fullControl = (fake: FakeDesktop, ...capturing: Capturing[]) => {
  act(() => {
    fake.set({ portals: { agentsFullControl: true, capturing } });
  });
};

/** Session 8's seat. */
const seat = (fields: Partial<Seat> = {}): Seat => ({
  asking: undefined,
  focused: "report",
  holds: ["report"],
  id: "agent-8",
  name: "Claude Code",
  pointer: undefined,
  taken: [],
  ...fields,
});

/** An application sharing a monitor, which is the sharing item's, not ours. */
const SCREEN_CAST = Capturing.ScreenCast(
  { appId: "us.zoom.Zoom", id: 5 },
  {
    sources: [
      Captured.Monitor({ description: "Dell Inc. DELL U2720Q", name: "DP-1" }),
    ],
  },
);

describe("Agents", () => {
  describe("full control", () => {
    it("shows nothing with no agent in, on a desk that asks", () => {
      const fake = new FakeDesktop();
      render(<Agents domicile={fake.domicile} />);
      captures(fake);

      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("shows an outlined pill the whole time, with no agent in", async () => {
      const fake = new FakeDesktop();
      render(<Agents domicile={fake.domicile} />);
      fullControl(fake);
      await userEvent.click(
        await screen.findByRole("button", { name: "Agents: full control" }),
      );

      expect(
        await screen.findByText("Agents get full control without asking"),
      ).toBeInTheDocument();
    });
  });

  describe("an agent", () => {
    const CLAUDE = Capturing.Agent(
      { appId: "", id: 8 },
      {
        actions: [
          { atMs: NOW, said: "Clicked in Notes" },
          { atMs: NOW - 2 * 60 * 1000, said: "Read Pull requests" },
        ],
        agent: "Claude Code",
        reach: {
          kind: "windows",
          windows: [
            { app: undefined, browser: false, id: "n1", title: "Notes" },
            { app: undefined, browser: true, id: "w1", title: "Pull requests" },
          ],
        },
      },
    );

    it("wears a warning when agents have full control", async () => {
      const fake = new FakeDesktop();
      render(<Agents domicile={fake.domicile} />);
      fullControl(fake, CLAUDE);
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code" }),
      );

      expect(
        await screen.findByText(
          "Let in without asking: this desk gives agents full control.",
        ),
      ).toBeInTheDocument();
    });

    it("gets a pill of its own, named as it names itself", async () => {
      const fake = new FakeDesktop();
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, SCREEN_CAST, CLAUDE);

      const pill = await screen.findByRole("button", { name: "Claude Code" });
      expect(
        screen.queryByRole("button", { name: "Sharing screen" }),
      ).not.toBeInTheDocument();
      await restOn(pill);
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Claude Code can see and use Notes and Pull requests",
      );
    });

    it("lists what it reaches and did last, changes it and stops it", async () => {
      const fake = new FakeDesktop();
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code" }),
      );

      expect(
        await screen.findByText("It can see and use Notes and Pull requests."),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole("list", { name: "What Claude Code did" }))
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["Clicked in Notesjust now", "Read Pull requests2 min ago"]);
      await userEvent.click(screen.getByRole("button", { name: "Change" }));
      await userEvent.click(screen.getByRole("button", { name: "Stop" }));
      expect(
        fake.calls.filter(([call]) => call.startsWith("portals.")),
      ).toEqual([
        ["portals.changeAgent", 8],
        ["portals.stopCapturing", 8],
      ]);
    });

    it("lists the windows it uses now, and the user takes one over", async () => {
      const fake = new FakeDesktop();
      fake.appear("report", { title: "Expense report" });
      fake.appear("pulls", { title: "Pull requests" });
      fake.set({ seats: { list: [seat({ holds: ["report", "pulls"] })] } });
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code" }),
      );

      const using = await screen.findByRole("list", {
        name: "What Claude Code is using",
      });
      expect(
        within(using)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "Expense reportTypingTake over",
        "Pull requestsIn useTake over",
      ]);
      await userEvent.click(
        within(using).getByRole("button", {
          name: "Take over Expense report",
        }),
      );
      expect(fake.calls).toContainEqual(["seats.takeOver", "report"]);
    });

    it("lists a browser window it uses, by its page", async () => {
      const fake = new FakeDesktop();
      fake.openBrowser("https://example.com/canvas");
      fake.set({ seats: { list: [seat({ focused: "1", holds: ["1"] })] } });
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code" }),
      );

      const using = await screen.findByRole("list", {
        name: "What Claude Code is using",
      });
      expect(
        within(using)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["https://example.com/canvasTypingTake over"]);
      await userEvent.click(
        within(using).getByRole("button", {
          name: "Take over https://example.com/canvas",
        }),
      );
      expect(fake.calls).toContainEqual(["seats.takeOver", "1"]);
    });

    // As a window its opener wrote into.
    it("lists a browser window with no title or address", async () => {
      const fake = new FakeDesktop();
      fake.openBrowser("");
      fake.set({ seats: { list: [seat({ focused: "1", holds: ["1"] })] } });
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code" }),
      );

      expect(
        await screen.findByRole("button", {
          name: "Take over Untitled window",
        }),
      ).toBeVisible();
    });

    it("lists the windows the user took from it, and gives one back", async () => {
      const fake = new FakeDesktop();
      fake.appear("report", { title: "Expense report" });
      fake.set({
        seats: {
          list: [seat({ focused: undefined, holds: [], taken: ["report"] })],
        },
      });
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code · Paused" }),
      );

      const using = await screen.findByRole("list", {
        name: "What Claude Code is using",
      });
      expect(
        within(using)
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual(["Expense reportPaused: you're using itGive back"]);
      await userEvent.click(
        within(using).getByRole("button", {
          name: "Give Expense report back",
        }),
      );
      expect(fake.calls).toContainEqual(["seats.giveBack", "report"]);
    });

    it("turns the pill amber and paused while the user has a window of its", async () => {
      const fake = new FakeDesktop();
      fake.appear("report", { title: "Expense report" });
      fake.set({ seats: { list: [seat()] } });
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      const pill = await screen.findByRole("button", { name: "Claude Code" });
      expect(pill).not.toHaveAttribute("data-paused");

      act(() => {
        fake.set({
          seats: {
            list: [seat({ focused: undefined, holds: [], taken: ["report"] })],
          },
        });
      });

      expect(pill).toHaveAttribute("data-paused");
      expect(pill).toHaveTextContent("Claude Code · Paused");
    });

    it("keeps its full control warning while paused", async () => {
      const fake = new FakeDesktop();
      fake.appear("report", { title: "Expense report" });
      fake.set({ seats: { list: [seat()] } });
      render(<Agents domicile={fake.domicile} />);
      fullControl(fake, CLAUDE);
      const pill = await screen.findByRole("button", { name: "Claude Code" });
      expect(pill.querySelector("[data-full-control]")).not.toBeNull();

      act(() => {
        fake.set({
          seats: {
            list: [seat({ focused: undefined, holds: [], taken: ["report"] })],
          },
        });
      });

      expect(pill).toHaveAttribute("data-paused");
      expect(pill.querySelector("[data-full-control]")).not.toBeNull();
    });

    it("drops no notice when the user takes a window, which its banner tells", async () => {
      const fake = new FakeDesktop();
      fake.appear("report", { title: "Expense report" });
      fake.set({ seats: { list: [seat()] } });
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      await screen.findByRole("button", { name: "Claude Code" });

      act(() => {
        fake.set({
          seats: {
            list: [seat({ focused: undefined, holds: [], taken: ["report"] })],
          },
        });
      });

      await screen.findByRole("button", { name: "Claude Code · Paused" });
      expect(screen.queryByRole("status")).toBeNull();
    });

    it("lists nothing it uses before it uses a window", async () => {
      const fake = new FakeDesktop();
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, CLAUDE);
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code" }),
      );

      await screen.findByText("It can see and use Notes and Pull requests.");
      expect(
        screen.queryByRole("list", { name: "What Claude Code is using" }),
      ).not.toBeInTheDocument();
    });

    it("says when it has full control", async () => {
      const fake = new FakeDesktop();
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(fake, { ...CLAUDE, actions: [], reach: { kind: "desk" } });
      await userEvent.click(
        await screen.findByRole("button", { name: "Claude Code" }),
      );

      expect(
        await screen.findByText("It has full control."),
      ).toBeInTheDocument();
    });
  });

  describe("several agent sessions", () => {
    const session = (id: number, agent: string, title: string) =>
      Capturing.Agent(
        { appId: "", id },
        {
          actions: [{ atMs: NOW, said: `Read ${title}` }],
          agent,
          reach: {
            kind: "windows",
            windows: [{ app: undefined, browser: true, id: `w${id}`, title }],
          },
        },
      );

    it("share one pill, named by the agent and counted", async () => {
      const fake = new FakeDesktop();
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(
        fake,
        session(8, "Claude Code", "Notes"),
        session(9, "Claude Code", "Pull requests"),
      );

      expect(
        (await screen.findAllByRole("button")).map(
          (button) => button.textContent,
        ),
      ).toEqual(["Claude Code2"]);
      await restOn(
        screen.getByRole("button", { name: "2 Claude Code sessions" }),
      );
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "2 Claude Code sessions are in control",
      );
    });

    it("name the pill Agents when the agents differ", async () => {
      const fake = new FakeDesktop();
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(
        fake,
        session(8, "Claude Code", "Notes"),
        session(9, "Codex", "~/src"),
      );

      expect(
        (await screen.findByRole("button", { name: "2 agents" })).textContent,
      ).toBe("Agents2");
    });

    it("list each session, with its own buttons and one to stop all", async () => {
      const fake = new FakeDesktop();
      render(<Agents clock={clock} domicile={fake.domicile} />);
      captures(
        fake,
        session(8, "Claude Code", "Notes"),
        session(9, "Codex", "~/src"),
      );
      await userEvent.click(
        await screen.findByRole("button", { name: "2 agents" }),
      );

      expect(
        await screen.findByText("2 agents are in control"),
      ).toBeInTheDocument();
      const codex = screen.getByRole("region", { name: "Codex, 2 of 2" });
      expect(
        within(codex).getByText("Can see and use ~/src."),
      ).toBeInTheDocument();
      expect(within(codex).getByText("Read ~/src")).toBeInTheDocument();
      await userEvent.click(
        within(codex).getByRole("button", { name: "Change" }),
      );
      await userEvent.click(
        within(
          screen.getByRole("region", { name: "Claude Code, 1 of 2" }),
        ).getByRole("button", { name: "Stop" }),
      );
      await userEvent.click(screen.getByRole("button", { name: "Stop all" }));
      expect(
        fake.calls.filter(([call]) => call.startsWith("portals.")),
      ).toEqual([
        ["portals.changeAgent", 9],
        ["portals.stopCapturing", 8],
        ["portals.stopCapturing", 8],
        ["portals.stopCapturing", 9],
      ]);
    });
  });
});
