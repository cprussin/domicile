import { describe, expect, it } from "bun:test";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { Browser } from "./browser";
import { ImportDialog } from "./ImportDialog";
import type { ImportProgress, ImportSource } from "./import-source";

const PERSONAL: ImportSource = {
  account: "sam@example.com",
  from: "Google Chrome",
  id: "google-chrome/Default",
  lastImport: undefined,
  profile: "Personal",
};
const WORK: ImportSource = {
  ...PERSONAL,
  account: undefined,
  id: "google-chrome/Profile 1",
  profile: "Work",
};

/** The dialog, open, with `overrides`, and what it reported. */
const renderDialog = (
  overrides: Partial<
    Pick<Browser, "importHistory" | "importSources" | "removeImportedHistory">
  > = {},
) => {
  const said: unknown[][] = [];
  const say =
    (name: string) =>
    (...args: unknown[]) => {
      said.push([name, ...args]);
    };
  const unused = () => Promise.reject(new Error("not faked"));
  const dialog = (open: boolean) => (
    <ImportDialog
      importHistory={unused}
      importSources={() =>
        Promise.resolve({ imported: false, sources: [PERSONAL, WORK] })
      }
      onFailed={say("failed")}
      onImported={say("imported")}
      onOpenChange={say("open")}
      onRemoved={say("removed")}
      onRemoveFailed={say("remove failed")}
      open={open}
      removeImportedHistory={unused}
      {...overrides}
    />
  );
  const { rerender } = render(dialog(true));
  return {
    said,
    setOpen: (open: boolean) => {
      rerender(dialog(open));
    },
    user: userEvent.setup(),
  };
};

describe(ImportDialog, () => {
  it("imports the profile picked, showing how far it has got", async () => {
    const running = Promise.withResolvers<number>();
    const asked: { id: string; onProgress: (at: ImportProgress) => void }[] =
      [];
    const { said, user } = renderDialog({
      importHistory: (id, onProgress) => {
        asked.push({ id, onProgress });
        return running.promise;
      },
    });
    await user.click(await screen.findByRole("radio", { name: /Work/ }));
    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(
      await screen.findByRole("dialog", {
        name: "Importing from Google Chrome",
      }),
    ).toBeInTheDocument();
    expect(asked.map(({ id }) => id)).toEqual([WORK.id]);

    act(() => {
      asked[0]?.onProgress({ done: 1200, total: 4000 });
    });
    expect(
      screen.getByRole("progressbar", { name: "Visits imported" }),
    ).toHaveAttribute("aria-valuenow", "1200");

    running.resolve(3);
    await waitFor(() => {
      expect(said).toEqual([
        ["open", false],
        ["imported", 3, WORK],
      ]);
    });
  });

  it("goes back to the choice and says why when an import fails", async () => {
    const error = new Error("the disk is full");
    const { said, user } = renderDialog({
      importHistory: () => Promise.reject(error),
    });
    await screen.findByRole("radio", { name: /Personal/ });
    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(
      await screen.findByRole("dialog", { name: "Import history" }),
    ).toBeInTheDocument();
    expect(said).toEqual([["failed", error]]);
  });

  it("offers to remove what an import that failed had copied", async () => {
    const copied = { visits: false };
    const { user } = renderDialog({
      importHistory: () => {
        copied.visits = true;
        return Promise.reject(new Error("the disk is full"));
      },
      importSources: () =>
        Promise.resolve({ imported: copied.visits, sources: [PERSONAL] }),
    });
    await screen.findByRole("radio", { name: /Personal/ });
    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(
      await screen.findByRole("button", { name: "Remove imported history" }),
    ).toBeInTheDocument();
  });

  it("says when there is no other browser", async () => {
    renderDialog({
      importSources: () => Promise.resolve({ imported: false, sources: [] }),
    });
    expect(
      await screen.findByText("No other browsers found"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("says why it couldn't look for other browsers", async () => {
    renderDialog({
      importSources: () => Promise.reject(new Error("no home directory")),
    });
    expect(await screen.findByText("no home directory")).toBeInTheDocument();
  });

  it("offers to remove imported history only once some was imported", async () => {
    renderDialog();
    await screen.findByRole("radio", { name: /Personal/ });
    expect(
      screen.queryByRole("button", { name: "Remove imported history" }),
    ).toBeNull();
  });

  it("removes imported history after asking, its browser there or not", async () => {
    const { said, user } = renderDialog({
      importSources: () => Promise.resolve({ imported: true, sources: [] }),
      removeImportedHistory: () => Promise.resolve(),
    });
    await user.click(
      await screen.findByRole("button", { name: "Remove imported history" }),
    );
    expect(said).toEqual([]);
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(said).toEqual([["open", false], ["removed"]]);
    });
  });

  it("opens on the choice after closing on the question of removing", async () => {
    const { setOpen, user } = renderDialog({
      importSources: () => Promise.resolve({ imported: true, sources: [] }),
    });
    await user.click(
      await screen.findByRole("button", { name: "Remove imported history" }),
    );
    await screen.findByRole("dialog", { name: "Remove imported history?" });
    setOpen(false);
    setOpen(true);
    expect(
      await screen.findByRole("dialog", { name: "Import history" }),
    ).toBeInTheDocument();
  });
});
