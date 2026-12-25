import { describe, expect, it } from "bun:test";

import {
  APP_FOCUS_RELEASE_REQUESTED_EVENT,
  APP_FOCUS_REQUESTED_EVENT,
  APP_PRESENTED_EVENT,
} from "./app-element";

describe("the <app> element's events", () => {
  // tsc checks these too: an event with no type of its own is an `Event`, which
  // has no `detail`.
  it("type their detail on the element and on the document", () => {
    const heard: unknown[] = [];
    const listening = new AbortController();
    const { signal } = listening;
    const app = document.body.appendChild(document.createElement("app"));
    app.addEventListener(
      APP_PRESENTED_EVENT,
      ({ detail }) => heard.push(["presented", detail.appId]),
      { signal },
    );
    document.addEventListener(
      APP_FOCUS_REQUESTED_EVENT,
      ({ detail }) => heard.push(["asked", detail.appId]),
      { signal },
    );
    document.addEventListener(
      APP_FOCUS_RELEASE_REQUESTED_EVENT,
      ({ detail }) => heard.push([detail.appId, detail.pressed?.tagName]),
      { signal },
    );
    const fire = (type: string, detail: unknown) =>
      app.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));

    fire(APP_PRESENTED_EVENT, { appId: "1" });
    fire(APP_FOCUS_REQUESTED_EVENT, { appId: "1" });
    fire(APP_FOCUS_RELEASE_REQUESTED_EVENT, {
      appId: "1",
      pressed: document.body,
    });
    listening.abort();
    app.remove();

    expect(heard).toEqual([
      ["presented", "1"],
      ["asked", "1"],
      ["1", "BODY"],
    ]);
  });
});

describe("the <app> element's properties", () => {
  // tsc checks this: the engine reflects each one, and happy-dom none.
  it("are typed as the engine's", () => {
    const app = document.createElement("app");
    Object.assign(app, { frame: 3, resizing: false });
    const { frame, resizing }: { frame: number; resizing: boolean } = app;

    expect({ frame, resizing }).toEqual({ frame: 3, resizing: false });
  });
});
