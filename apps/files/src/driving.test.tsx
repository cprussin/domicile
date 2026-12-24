import { describe, expect, it, mock, setDefaultTimeout } from "bun:test";
import { spyOnConsoleError } from "@domicile-desktop/test-support/console-error";
import { screen, waitFor } from "@testing-library/react";
import { drag } from "./drag.fixture";
import type { Drive } from "./drives";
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
  name: "Backup",
  path: STICK,
};

const rendered = async (drive: Drive) => {
  const drives = {
    eject: mock((_drive: Drive) => Promise.resolve()),
    mount: mock((_drive: Drive) => Promise.resolve(STICK)),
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
