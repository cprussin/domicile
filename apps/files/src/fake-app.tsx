// The app for the tests, over folders held in memory.

import { mock } from "bun:test";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import type { Tree } from "./fake-files";
import {
  fakeContents,
  fakeFolders,
  fakeService,
  fakeStorage,
} from "./fake-files";
import type { FilesService } from "./files-service";
import { storeIn } from "./store";

type Over = {
  contents?: Parameters<typeof fakeContents>[0];
  folders?: Folders;
  service?: Partial<FilesService>;
};

/** The app at `/home/me`, over what `tree` holds. */
export const renderApp = (tree: Tree, over: Over = {}) => {
  const desk = {
    open: mock((_path: string, _app?: string) => Promise.resolve()),
  };
  const store = storeIn(fakeStorage());
  render(
    <App
      desk={desk}
      folders={over.folders ?? fakeFolders()}
      home="/home/me"
      previews={{
        files: fakeContents({ ...emptyFilesOf(tree), ...over.contents }),
        thumbnails: {
          keep: () => Promise.reject(new Error("no video has a frame")),
          of: () => Promise.resolve(undefined),
        },
      }}
      service={{ ...fakeService(tree), ...over.service }}
      store={store}
    />,
  );
  return { desk, store, user: userEvent.setup() };
};

const emptyFilesOf = (tree: Tree): Record<string, string> =>
  Object.fromEntries(
    Object.entries(tree).flatMap(([folder, items]) =>
      items.map(({ name }) => [`${folder}/${name}`, ""]),
    ),
  );
