import { describe, expect, it } from "bun:test";
import { FakeDomicile } from "./domicile.fixture.ts";
import type { ByRole } from "./elements.ts";
import { elementsByRole } from "./elements.ts";

describe("elementsByRole", () => {
  it("acts on the one element of the role and name", async () => {
    const { button, domicile } = desk();

    await button("Save").click();

    expect(domicile.ran).toStrictEqual([
      "accessibility --window w1 --json",
      "accessibility-act --window w1 e2 click",
    ]);
  });

  it("fills and focuses", async () => {
    const { domicile, find } = desk();

    await find("textbox").fill("Ada L");
    await find("textbox").focus();

    expect(acts(domicile)).toStrictEqual([
      "accessibility-act --window w1 e1 set-text Ada L",
      "accessibility-act --window w1 e1 focus",
    ]);
  });

  it("matches a name by part, whole or by pattern", async () => {
    const { find } = desk();
    const count = (by: ByRole) => find("button", by).count();

    expect(await count({ name: "save" })).toBe(2);
    expect(await count({ exact: true, name: "save" })).toBe(0);
    expect(await count({ exact: true, name: "Save" })).toBe(1);
    expect(await count({ name: /^save as/iu })).toBe(1);
  });

  it("takes AT-SPI's own role too", async () => {
    const { find } = desk();

    expect(await find("status bar").count()).toBe(1);
  });

  it("reads an editable element's text, and any other's name", async () => {
    const { find } = desk();

    expect(await find("textbox").textContent()).toBe("typed");
    expect(await find("status bar").textContent()).toBe("Ready");
  });

  it("reads a check box's or a toggle's state", async () => {
    const { button, find } = desk();

    expect(await find("checkbox").isChecked()).toBe(true);
    expect(await button("Bold").isChecked()).toBe(true);
    expect(await button("Save").isChecked()).toBe(false);
  });

  it("says what there was when it isn't one", async () => {
    const { find } = desk();
    const soon = { timeout: 0 };

    await expect(find("button", { name: "Quit" }).click(soon)).rejects.toThrow(
      'no button "Quit" in the window',
    );
    await expect(find("button", { name: /^S/u }).click(soon)).rejects.toThrow(
      '2 of button /^S/u in the window, not one: push button "Save", push button "Save as"',
    );
  });

  it("doesn't guess in a window too big to list whole", async () => {
    const { button, domicile } = desk();
    domicile.cut = true;

    await expect(button("Save").count()).rejects.toThrow(
      'the window has too much in it to look for button "Save"',
    );
    await expect(button("Save").click({ timeout: 0 })).rejects.toThrow(
      "the window has too much in it",
    );
  });

  it("says what it couldn't read when it finds none", async () => {
    const { domicile, find } = desk();
    domicile.unlisted = [{ why: "70000 children" }];

    await expect(
      find("button", { name: "Quit" }).click({ timeout: 0 }),
    ).rejects.toThrow(
      'no button "Quit" in the window; part of it can\'t be read: 70000 children',
    );
    expect(await find("button", { name: "Save as" }).count()).toBe(1);
  });

  it("picks one by its place", async () => {
    const { domicile, find } = desk();

    await find("button").nth(1).click();

    expect(acts(domicile)).toStrictEqual([
      "accessibility-act --window w1 e3 click",
    ]);
  });

  it("waits for the element, through an app with no tree yet", async () => {
    const { button, domicile } = desk();
    let looks = 0;
    domicile.onRun = () => {
      looks += 1;
      if (looks < 3) {
        throw new Error("the app says nothing");
      }
    };

    await button("Save").waitFor();

    expect(looks).toBe(3);
  });
});

const desk = () => {
  const domicile = new FakeDomicile();
  domicile.elements = [
    element("e1", "entry", "Name", { text: "typed" }),
    element("e2", "push button", "Save"),
    element("e3", "push button", "Save as"),
    element("e4", "toggle button", "Bold", { states: ["pressed"] }),
    element("e5", "check box", "Wrap", { states: ["checked"] }),
    element("e6", "status bar", "Ready"),
  ];
  const find = (role: string, by?: ByRole) =>
    elementsByRole(domicile, "w1", role, by);
  return {
    button: (name: string) => find("button", { exact: true, name }),
    domicile,
    find,
  };
};

const element = (
  ref: string,
  role: string,
  name: string,
  more: { states?: string[]; text?: string } = {},
) => ({ depth: 1, name, ref, role, states: [], ...more });

const acts = ({ ran }: FakeDomicile) =>
  ran.filter((command) => command.startsWith("accessibility-act"));
