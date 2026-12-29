import { expect, it } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";

import { entryOf } from "./entry";
import { fakeContents, item } from "./fake-files";
import { InsideView } from "./InsideView";

it("shows a picture once all of it is there", async () => {
  const at = (modified_ms: number) => (
    <InsideView
      entry={entryOf("/a.png", item("a.png", { modified_ms }))}
      previews={previews}
    />
  );
  const { rerender } = render(at(1));
  // Half of it is downloaded.
  fireEvent.error(await screen.findByRole("img", { name: "a.png" }));
  expect(screen.queryByRole("img", { name: "a.png" })).toBeNull();
  rerender(at(2));
  expect(await screen.findByRole("img", { name: "a.png" })).toBeVisible();
});

const previews = {
  files: fakeContents({}, "png"),
  thumbnails: {
    keep: () => Promise.reject(new Error("no video has a frame")),
    of: () => Promise.resolve(undefined),
  },
};
