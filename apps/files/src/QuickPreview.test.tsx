import { describe, expect, it, mock } from "bun:test";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { EntryKind } from "./entry";
import { fakeContents } from "./fake-files";
import { QuickPreview } from "./QuickPreview";

describe("QuickPreview", () => {
  it("steps once for each arrow", async () => {
    const onStep = mock((_by: -1 | 1) => undefined);
    render(
      <QuickPreview
        entry={ALPS}
        onClose={() => undefined}
        onClosed={() => undefined}
        onOpen={() => undefined}
        onStep={onStep}
        previews={{
          files: fakeContents({}, ""),
          thumbnails: {
            keep: () => Promise.reject(new Error("no video has a frame")),
            of: () => Promise.resolve(undefined),
          },
        }}
        service={{ openers: () => Promise.resolve({ apps: [], known: true }) }}
      />,
    );
    const large = await screen.findByRole("dialog", { name: "Alps" });
    await waitFor(() => {
      expect(large).toContainElement(document.activeElement as HTMLElement);
    });
    await userEvent.setup().keyboard("{ArrowRight}{ArrowLeft}");
    expect(onStep.mock.calls).toEqual([[1], [-1]]);
  });
});

const ALPS = {
  changed: undefined,
  kind: EntryKind.Folder,
  line: undefined,
  link: false,
  name: "Alps",
  path: "/home/me/Alps",
  size: 0,
  was: undefined,
};
