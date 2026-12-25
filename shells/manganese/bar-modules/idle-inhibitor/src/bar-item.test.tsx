import { describe, expect, it } from "bun:test";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import { DomicileProvider } from "@domicile-desktop/sdk-react/domicile-provider";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { IdleInhibitor } from "./bar-item";

describe("IdleInhibitor", () => {
  it("asks the desk's Inhibit portal, once for every bar", async () => {
    const fake = new FakeDesktop();
    render(
      <DomicileProvider domicile={fake.domicile}>
        <IdleInhibitor />
        <IdleInhibitor />
      </DomicileProvider>,
    );

    await userEvent.click(screen.getAllByRole("button")[0] as HTMLElement);

    expect(fake.calls).toEqual([
      ["session.idleHolds"],
      ["dbus.call", expect.objectContaining({ member: "Inhibit" })],
    ]);
    for (const toggle of screen.getAllByRole("button")) {
      expect(toggle).toBeDisabled();
    }
  });

  it("names a page that holds the desk awake as a web page", async () => {
    const fake = new FakeDesktop();
    const holds = fakeListening<readonly string[]>();
    fake.answer("session.idleHolds", holds.answer);
    render(
      <DomicileProvider domicile={fake.domicile}>
        <IdleInhibitor />
      </DomicileProvider>,
    );
    await act(async () => {
      holds.say(["domicile-browser"]);
      await new Promise((done) => setTimeout(done, 0));
    });

    expect(
      screen.getByRole("button", {
        name: "Screens kept on by a web page — click to keep them on too",
      }),
    ).toBeVisible();
  });

  it("names what else holds the desk awake by app, but not its own hold", async () => {
    const fake = new FakeDesktop();
    const holds = fakeListening<readonly string[]>();
    fake.answer("session.idleHolds", holds.answer);
    render(
      <DomicileProvider domicile={fake.domicile}>
        <IdleInhibitor />
      </DomicileProvider>,
    );
    await act(async () => {
      holds.say(["slack", "domicile"]);
      await new Promise((done) => setTimeout(done, 0));
    });

    expect(
      screen.getByRole("button", {
        name: "Screens kept on by Slack — click to keep them on too",
      }),
    ).toBeVisible();
  });
});
