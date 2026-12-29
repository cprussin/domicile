import { afterEach, describe, expect, it } from "bun:test";
import { WEBVIEW_SOUND_CHANGE_EVENT } from "@domicile-desktop/sdk/webview-element";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { TabSound } from "./TabSound";
import { browserWindowId } from "./window";

const views: HTMLElement[] = [];

/** A fake `<webview>` of browser window `id`, muted as the engine mutes. */
const page = (id: string, sitePermissions: Record<string, string>) => {
  const view = document.createElement("webview");
  view.setAttribute("window", id);
  const sounds = (sound: { playingSound?: boolean; soundMuted?: boolean }) => {
    act(() => {
      Object.assign(view, sound);
      view.dispatchEvent(
        new Event(WEBVIEW_SOUND_CHANGE_EVENT, { bubbles: true }),
      );
    });
  };
  Object.assign(view, {
    playingSound: false,
    setSiteMuted: (soundMuted: boolean) => {
      sounds({ soundMuted });
    },
    sitePermissions: () => sitePermissions,
    soundMuted: false,
  });
  document.body.append(view);
  views.push(view);
  return { sounds, view };
};

const SITE = { camera: "ask" };

describe("TabSound", () => {
  afterEach(() => {
    for (const view of views.splice(0)) {
      view.remove();
    }
  });

  it("shows a speaker while its page plays sound, which mutes the site", async () => {
    const { sounds, view } = page("1", SITE);
    page("2", SITE).sounds({ playingSound: true });
    render(<TabSound windows={[browserWindowId("1")]} />);
    expect(screen.queryByRole("button")).toBeNull();

    sounds({ playingSound: true });
    await userEvent.click(screen.getByRole("button", { name: "Mute site" }));
    expect(view.soundMuted).toBe(true);

    // Kept while the page is quiet, for the user to undo.
    sounds({ playingSound: false });
    await userEvent.click(screen.getByRole("button", { name: "Unmute site" }));
    expect(view.soundMuted).toBe(false);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("only says that a page with no site plays sound", () => {
    page("1", {}).sounds({ playingSound: true });
    render(<TabSound windows={[browserWindowId("1")]} />);

    expect(screen.getByRole("img", { name: "Playing sound" })).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("mutes every site a group's tab hears", async () => {
    const first = page("1", SITE);
    const second = page("2", SITE);
    first.sounds({ playingSound: true, soundMuted: true });
    second.sounds({ playingSound: true });
    render(<TabSound windows={["1", "2"].map(browserWindowId)} />);

    await userEvent.click(screen.getByRole("button", { name: "Mute site" }));

    expect([first, second].map(({ view }) => view.soundMuted)).toStrictEqual([
      true,
      true,
    ]);
  });

  it("unmutes a group's site beside a page with none that plays", async () => {
    const site = page("1", SITE);
    site.sounds({ playingSound: true, soundMuted: true });
    page("2", {}).sounds({ playingSound: true });
    render(<TabSound windows={["1", "2"].map(browserWindowId)} />);

    await userEvent.click(screen.getByRole("button", { name: "Unmute site" }));

    expect(site.view.soundMuted).toBe(false);
  });

  it("shows nothing for a window that is no page", () => {
    const { sounds, view } = page("1", SITE);
    sounds({ playingSound: true });
    // As an app module's own <webview>.
    view.removeAttribute("window");
    const { container } = render(<TabSound windows={["app:1"]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
