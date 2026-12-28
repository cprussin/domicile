// The app for the tests, over folders held in memory.

import { expect, mock } from "bun:test";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { configure, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { clipIn } from "./clip";
import type { Drives } from "./drives";
import type { Tree } from "./fake-files";
import { fakeContents, fakeDrive, fakeStorage } from "./fake-files";
import type { FilesService } from "./files-service";
import { marksIn } from "./marks";
import { pinsIn } from "./pins";
import type { Start } from "./start";
import type { Look } from "./store";
import { storeIn } from "./store";

// CI runs every task at once, so a page can take longer than the 1 s these wait
// by default.
configure({ asyncUtilTimeout: 4000 });

type Over = {
  drives?: Drives;
  contents?: Parameters<typeof fakeContents>[0];
  folders?: Folders;
  look?: Look;
  service?: Partial<FilesService>;
  start?: Start;
};

const NO_DRIVES: Drives = {
  eject: () => Promise.reject(new Error("no drive")),
  mount: () => Promise.reject(new Error("no drive")),
  unlock: () => Promise.reject(new Error("no drive")),
  watch: () => () => undefined,
};

/** The app at `/home/me`, over what `tree` holds. */
export const renderApp = (tree: Tree, over: Over = {}) => {
  const drive = fakeDrive(tree);
  const { folders, service } = drive;
  const desk = {
    close: mock(() => undefined),
    copyText: mock((_text: string) => Promise.resolve()),
    open: mock((_path: string, _app?: string) => Promise.resolve()),
    openTerminal: mock((_folder: string) => Promise.resolve()),
  };
  const storage = fakeStorage();
  const pins = pinsIn(storage);
  const store = storeIn(storage);
  if (over.look !== undefined) {
    store.write(over.look);
  }
  render(
    <App
      clip={clipIn(storage)}
      desk={desk}
      drives={over.drives ?? NO_DRIVES}
      folders={over.folders ?? folders}
      home="/home/me"
      marks={marksIn(storage)}
      pins={pins}
      previews={{
        files: fakeContents(over.contents ?? {}, ""),
        thumbnails: {
          keep: () => Promise.reject(new Error("no video has a frame")),
          of: () => Promise.resolve(undefined),
        },
      }}
      service={{ ...service, ...over.service }}
      start={over.start}
      store={store}
    />,
  );
  return { desk, drive, pins, store, user: userEvent.setup() };
};

export const options = () =>
  screen
    .queryAllByRole("option")
    .map((each) => each.getAttribute("aria-label"));

export const option = (name: string) => screen.findByRole("option", { name });

export const picked = () =>
  screen
    .queryAllByRole("option", { selected: true })
    .map((each) => each.getAttribute("aria-label"));

export const listed = async (...names: string[]) => {
  await waitFor(() => {
    expect(options()).toEqual(names);
  });
};
