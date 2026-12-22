import { beforeEach, describe, expect, it } from "bun:test";
import { drawAt } from "@domicile-desktop/test-support/popup-layout";

import { draw, findDrawn } from "./drawn.fixture";
import { controlsOf, titlesOf } from "./shell-targets";

beforeEach(findDrawn);

describe("controlsOf", () => {
  it("is each control the bars and panels show", () => {
    const button = draw(<button type="button">Launcher</button>, 0);
    const link = draw(<a href="https://domicile-desktop.com">Site</a>, 40);
    const field = draw(<input aria-label="Search" />, 80);
    const tab = draw(
      <div role="tab" tabIndex={0}>
        Sound
      </div>,
      120,
    );
    draw(<p>Connected</p>, 160);

    expect(controlsOf(document)).toEqual([button, link, field, tab]);
  });

  it("is each row that turns on, such as in an app's tray menu", () => {
    const rows = (
      ["checkbox", "menuitemcheckbox", "menuitemradio", "radio"] as const
    ).map((role, at) =>
      draw(
        <div role={role} tabIndex={0}>
          Quiet
        </div>,
        at * 40,
      ),
    );

    expect(controlsOf(document)).toEqual(rows);
  });

  it("leaves out what a press wouldn't reach", () => {
    draw(<button disabled type="button" />, 0);
    draw(<button data-disabled="" type="button" />, 40);
    draw(<button aria-disabled type="button" />, 80);
    draw(<button type="button" />, 120).style.display = "none";
    draw(<button type="button" />, 160);
    draw(<div />, 160);
    drawAt(draw(<button type="button" />, 200), {
      height: 0,
      width: 20,
      x: 200,
      y: 10,
    });

    expect(controlsOf(document)).toEqual([]);
  });

  it("counts a control whose icon or label is drawn over it", () => {
    const button = draw(
      <button type="button">
        <span />
      </button>,
      0,
    );
    const icon = button.querySelector("span");
    document.elementsFromPoint = () => (icon === null ? [] : [icon, button]);

    expect(controlsOf(document)).toEqual([button]);
  });

  it("leaves the windows' own controls out", () => {
    const main = draw(
      <main>
        <button type="button">Close</button>
      </main>,
      0,
    );
    const close = main.querySelector("button");
    if (close === null) {
      throw new Error("the window drew no Close button");
    } else {
      drawAt(close, { height: 20, width: 20, x: 0, y: 10 });
      document.elementsFromPoint = () => [close, main];

      expect(controlsOf(document)).toEqual([]);
    }
  });
});

describe("titlesOf", () => {
  it("is each other window's title, or its tab", () => {
    draw(<div data-focus="focused" data-window="browser:1" />, 0);
    const tab = draw(<div data-focus="resting" data-window="browser:2" />, 40);
    const title = draw(<div data-focus="resting" data-window="app:foot" />, 80);

    expect(titlesOf(document, "browser:1")).toEqual([
      { element: tab, id: "browser:2" },
      { element: title, id: "app:foot" },
    ]);
  });

  it("counts one under the sheet that drags its group while Super is held", () => {
    const tab = draw(<div data-focus="resting" data-window="browser:2" />, 0);
    draw(<div aria-hidden data-window="browser:1" />, 0);

    expect(titlesOf(document, "browser:1")).toEqual([
      { element: tab, id: "browser:2" },
    ]);
  });

  it("leaves out one a fullscreen window covers", () => {
    draw(<div data-focus="resting" data-window="browser:2" />, 0);
    draw(<section />, 0);

    expect(titlesOf(document, undefined)).toEqual([]);
  });
});
