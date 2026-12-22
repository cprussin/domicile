import { describe, expect, it } from "bun:test";

import { hearDesktopUpdates } from "./desktop-updates.ts";

const lines = (...messages: readonly unknown[]) =>
  new Blob(messages.map((message) => `${JSON.stringify(message)}\n`)).stream();

describe(hearDesktopUpdates, () => {
  it("goes on past a listener that throws, for displays and status", async () => {
    const failure = new Error("the app's listener failed");
    const thrown: unknown[] = [];
    const heard: unknown[] = [];

    await hearDesktopUpdates(
      lines(
        { displays: [], type: "display_list" },
        { status: { locked: true }, type: "status" },
        { status: { locked: false }, type: "status" },
      ),
      {
        displays: [
          () => {
            throw failure;
          },
          (listed) => heard.push(listed),
        ],
        statuses: [
          (status) => {
            heard.push(status);
            throw failure;
          },
        ],
      },
      (error) => thrown.push(error),
    );

    expect(heard).toEqual([[], { locked: true }, { locked: false }]);
    expect(thrown).toEqual([failure, failure, failure]);
  });
});
