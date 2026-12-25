import { describe, expect, it, mock, setDefaultTimeout } from "bun:test";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { act, screen, waitFor } from "@testing-library/react";
import { drag } from "./drag.fixture";
import type { Drive } from "./drives";
import { WrongPasswordError } from "./drives";
import { listed, option, options, renderApp } from "./fake-app";
import { item } from "./fake-files";

// The first test pays the warm-up, and CI runs every task at once.
setDefaultTimeout(15_000);

const STICK = "/run/media/me/Backup";

const TREE = {
  "/home/me": [item("notes.txt")],
  [STICK]: [item("Old", { kind: "folder" }), item("photo.jpg")],
};

const BACKUP: Drive = {
  hardware: "stick",
  id: "sda1",
  locked: false,
  name: "Backup",
  path: STICK,
};

const LOCKED: Drive = { ...BACKUP, locked: true, path: undefined };

const rendered = async (drive: Drive) => {
  const drives = {
    eject: mock((_drive: Drive) => Promise.resolve()),
    mount: mock((_drive: Drive) => Promise.resolve(STICK)),
    unlock: mock((_drive: Drive, _password: string) => Promise.resolve(STICK)),
    watch: (onDrives: (drives: readonly Drive[]) => void) => {
      onDrives([drive]);
      return () => undefined;
    },
  };
  const app = renderApp(TREE, { drives });
  await listed("notes.txt");
  return { ...app, drives };
};

const sidebar = (name: string) => screen.getByRole("button", { name });

describe("drives", () => {
  it("shows one with its room, and goes to it", async () => {
    const { user } = await rendered(BACKUP);
    await screen.findByText("12 GB free of 32 GB");
    await user.click(sidebar("Backup"));
    await listed("Old", "photo.jpg");
    expect(screen.getByRole("navigation", { name: "Path" }).textContent).toBe(
      "Backup",
    );
  });

  it("mounts one first when it is not", async () => {
    const { drives, user } = await rendered({ ...BACKUP, path: undefined });
    expect(screen.queryByRole("button", { name: "Eject Backup" })).toBeNull();
    await user.click(sidebar("Backup"));
    await listed("Old", "photo.jpg");
    expect(drives.mount).toHaveBeenCalledTimes(1);
  });

  it("leaves the user where they went while one was mounted", async () => {
    const { drives, user } = await rendered({ ...BACKUP, path: undefined });
    const mounting = Promise.withResolvers<string>();
    drives.mount.mockReturnValueOnce(mounting.promise);
    await user.click(sidebar("Backup"));
    await user.click(sidebar("Trash"));
    await listed();
    await act(async () => {
      mounting.resolve(STICK);
      await mounting.promise;
    });
    expect(screen.getByRole("navigation", { name: "Path" }).textContent).toBe(
      "Trash",
    );
  });

  it("asks for a locked one's password, again after a wrong one", async () => {
    const { drives, user } = await rendered(LOCKED);
    drives.unlock.mockRejectedValueOnce(new WrongPasswordError("no"));
    await user.click(sidebar("Backup"));
    await waitFor(() => {
      expect(screen.getByLabelText("Password")).toHaveFocus();
    });
    expect(sidebar("Unlock")).toBeDisabled();
    await user.keyboard("sesame{Enter}");
    await screen.findByText("That password didn't unlock it.");
    await user.keyboard("!{Enter}");
    await listed("Old", "photo.jpg");
    expect(drives.unlock.mock.calls.map(([, given]) => given)).toEqual([
      "sesame",
      "sesame!",
    ]);
    expect(drives.mount).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("can leave a locked one be", async () => {
    const { drives, user } = await rendered(LOCKED);
    await user.click(sidebar("Backup"));
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByLabelText("Password")).toBeNull();
    });
    expect(drives.unlock).not.toHaveBeenCalled();
    expect(options()).toEqual(["notes.txt"]);
  });

  it("says when a locked one can't be opened", async () => {
    const consoleError = spyOnConsoleError().mockImplementation(
      () => undefined,
    );
    const { drives, user } = await rendered(LOCKED);
    drives.unlock.mockRejectedValue(new Error("no"));
    await user.click(sidebar("Backup"));
    await user.type(await screen.findByLabelText("Password"), "sesame{Enter}");
    await screen.findByText("Couldn't open Backup");
    expect(screen.queryByLabelText("Password")).toBeNull();
    consoleError.mockRestore();
  });

  it("leaves one before it is ejected, and says it is safe", async () => {
    const { drives, user } = await rendered(BACKUP);
    await user.click(sidebar("Backup"));
    await listed("Old", "photo.jpg");
    await user.click(sidebar("Eject Backup"));
    await listed("notes.txt");
    await screen.findByText("Backup is safe to unplug");
    expect(drives.eject).toHaveBeenCalledWith(BACKUP);
  });

  it("says when one can't be ejected", async () => {
    const consoleError = spyOnConsoleError();
    const { drives, user } = await rendered(BACKUP);
    drives.eject.mockRejectedValue(new Error("no"));
    await user.click(sidebar("Eject Backup"));
    await screen.findByText("Couldn't eject Backup");
    expect(consoleError).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  it("copies onto another drive, and moves within one", async () => {
    const { drive, user } = await rendered(BACKUP);
    drag(await option("notes.txt"), sidebar("Backup"));
    await waitFor(async () => {
      const { items } = await drive.service.list(STICK);
      expect(items.map(({ name }) => name)).toContain("notes.txt");
    });
    expect(options()).toEqual(["notes.txt"]);
    await user.click(sidebar("Backup"));
    drag(await option("photo.jpg"), await option("Old"));
    await listed("Old", "notes.txt");
  });
});
