import { expect, test } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { render, screen, waitFor } from "@testing-library/react";

import { AGENT_PAGE, agentDemo } from "./agent-demo";
import { Shopping } from "./Shopping";

/** The demo, its page drawn in the test's own document, without the waits. */
const demo = ({ still }: { still: boolean }) => {
  const fake = new FakeDesktop();
  fake.openBrowser(`https://domicile-desktop.com${AGENT_PAGE}`);
  render(<Shopping />);
  const frame = document.createElement("iframe");
  Object.defineProperty(frame, "contentDocument", { value: document });
  const agent = agentDemo(fake, {
    frame: () => frame,
    still,
    wait: () => new Promise((resolve) => setTimeout(resolve, 0)),
  });
  return { ...agent, domicile: fake.domicile };
};

const names = () =>
  screen.queryAllByRole("listitem").map(({ textContent }) => textContent);

test("with less motion, it fills in the list once, without the visitor's focus", async () => {
  const { domicile, show } = demo({ still: true });
  show(true);

  await waitFor(() => {
    expect(screen.getByRole("checkbox", { name: "Butter" })).toBeChecked();
  });
  expect(names()).toEqual([
    "Bananas",
    "Flour",
    "Butter",
    "Brown sugar",
    "Chocolate chips",
  ]);
  expect(document.activeElement).toBe(document.body);
  expect(domicile.seats.list?.[0]?.holds).toEqual(["1"]);
  show(false);
});

test("it waits while the visitor has its window, and goes on once given back", async () => {
  const { domicile, show } = demo({ still: false });
  show(true);
  await waitFor(() => {
    expect(names()).toContain("Bananas");
  });

  domicile.seats.takeOver("1");
  expect(domicile.seats.list?.[0]).toMatchObject({ holds: [], taken: ["1"] });
  const then = names();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(names()).toEqual(then);

  domicile.seats.giveBack("1");
  await waitFor(() => {
    expect(names().length).toBeGreaterThan(then.length);
  });
  show(false);
});

test("the visitor's Stop lets it go, and so does leaving its workspace", () => {
  const { domicile, show } = demo({ still: false });
  show(true);
  expect(domicile.portals.capturing).toHaveLength(1);

  domicile.portals.stopCapturing(1);
  expect(domicile.portals.capturing).toEqual([]);
  expect(domicile.seats.list).toEqual([]);

  show(true);
  expect(domicile.portals.capturing).toHaveLength(1);
  show(false);
  expect(domicile.portals.capturing).toEqual([]);
});
