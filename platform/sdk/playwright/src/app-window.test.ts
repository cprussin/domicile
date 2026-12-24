import { describe, expect, it } from "bun:test";
import { appWindow } from "./app-window.ts";
import { FakeDomicile } from "./domicile.fixture.ts";
import { launchApp } from "./launch.ts";
import { seatOf } from "./seat.ts";

describe("appWindow", () => {
  it("types on the script's keyboard, once that is in the window", async () => {
    const domicile = new FakeDomicile();
    const window = appWindow(seatOf(domicile, 4), "w1");

    await window.press("ctrl+s");
    await window.type("hi there");

    expect(domicile.ran).toStrictEqual([
      "focus-window --agent 4 w1",
      "key --agent 4 --window w1 ctrl+s",
      "focus-window --agent 4 w1",
      "type --agent 4 --window w1 hi there",
    ]);
  });

  it("reads its title now, and says when it has closed", async () => {
    const domicile = new FakeDomicile();
    const window = appWindow(seatOf(domicile, 4), "w1");

    domicile.windows = [listed("w1", { title: "Draft" })];
    expect(await window.title()).toBe("Draft");

    domicile.windows = [];
    await expect(window.title()).rejects.toThrow("the window has closed");
  });

  it("closes, and waits until it has", async () => {
    const domicile = new FakeDomicile();
    domicile.windows = [listed("w1")];
    let looks = 0;
    domicile.onRun = (command) => {
      if (command.startsWith("list-windows")) {
        looks += 1;
        domicile.windows = looks < 2 ? domicile.windows : [];
      }
    };

    await appWindow(seatOf(domicile, 4), "w1").close();

    expect(domicile.ran[0]).toBe("close-window --window w1");
    expect(looks).toBe(2);
  });

  it("says a window didn't close", async () => {
    const domicile = new FakeDomicile();
    domicile.windows = [listed("w1")];

    await expect(
      appWindow(seatOf(domicile, 4), "w1").close({ timeout: 0 }),
    ).rejects.toThrow("the window did not close");
  });
});

describe("launchApp", () => {
  it("returns the window the program opens for the script", async () => {
    const domicile = new FakeDomicile();
    const before = [
      listed("mine", { held_by: "agent-4" }),
      listed("the user's"),
    ];
    domicile.windows = before;
    domicile.onRun = (command) => {
      if (command.startsWith("exec")) {
        domicile.windows = [
          ...before,
          listed("another user's"),
          listed("a page", { held_by: "agent-4", kind: "browser" }),
          listed("new", { held_by: "agent-4" }),
        ];
      }
    };

    const { id } = await launchApp(seatOf(domicile, 4), ["foot", "-e", "top"]);

    expect(id).toBe("new");
    expect(domicile.ran).toContain("exec --agent 4 foot -e top");
  });

  it("tells apart the windows of programs launched together", async () => {
    const domicile = new FakeDomicile();
    // The seat holds the window its keyboard is in, the newest.
    domicile.onRun = (command) => {
      const [run, program = ""] = command.split(" --agent 4 ");
      if (run === "exec") {
        domicile.windows = [
          ...domicile.windows.map((window) => ({ ...window, held_by: null })),
          listed(program, { held_by: "agent-4" }),
        ];
      }
    };
    const seat = seatOf(domicile, 4);

    const windows = await Promise.all([
      launchApp(seat, ["one"]),
      launchApp(seat, ["two"]),
    ]);

    expect(windows.map(({ id }) => id)).toStrictEqual(["one", "two"]);
  });

  it("says a program opened no window", async () => {
    await expect(
      launchApp(seatOf(new FakeDomicile(), 4), ["true"], { timeout: 0 }),
    ).rejects.toThrow("true opened no window");
  });
});

const listed = (id: string, more: object = {}) => ({
  app: null,
  held_by: null,
  id,
  kind: "native",
  title: "",
  ...more,
});
