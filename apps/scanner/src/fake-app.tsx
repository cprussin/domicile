// The app for the tests, over a scanner service that scans nothing real.

import { mock } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import type { Documents } from "./documents";
import { fakeService, fakeStorage } from "./fake-scanner";
import type { ScannerService } from "./scanner-service";
import { storeIn } from "./store";

const LAST = {
  kind: "flatbed scanner",
  model: "ET-3760",
  name: "test:0",
  vendor: "Epson",
};

/** What the desk does for the app: nothing real. */
export const fakeDesk = () => ({
  copyPicture: mock(async (_bytes: Uint8Array) => undefined),
  copyText: mock(async (_text: string) => undefined),
  email: mock(async (_subject: string, _paths: readonly string[]) => undefined),
  open: mock(async (_path: string) => undefined),
  print: mock(() => undefined),
  run: mock(async (_command: string, _paths: readonly string[]) => undefined),
});

/** A user who opens a letter, and saves in their Scans folder. */
export const fakeChooser = () => ({
  open: mock(
    async (): Promise<readonly string[] | undefined> => ["/home/me/letter.pdf"],
  ),
  openCardData: mock(
    async (): Promise<string | undefined> => "/home/me/R190808.txt",
  ),
  openProfile: mock(
    async (): Promise<string | undefined> => "/home/me/ET-3760.icc",
  ),
  saveAll: mock(async ({ names }: { names: readonly string[] }) =>
    names.map((name) => `/home/me/Scans/${name}`),
  ),
  saveOne: mock(async ({ name }: { name: string }) => `/home/me/Scans/${name}`),
});

const NO_FILE = { kind: 0, message: "no file" } as never;

/** The app, over a scanner used before unless `fresh`. */
export const renderApp = (
  over: Partial<ScannerService> = {},
  {
    first = true,
    fresh = false,
    storage = fakeStorage(),
    unsaved = [] as Documents,
  } = {},
) => {
  const service = fakeService(over);
  const store = storeIn(storage, first);
  if (!fresh) {
    store.scanner.write(LAST);
  }
  store.unsaved?.write(unsaved);
  const desk = fakeDesk();
  const chooser = fakeChooser();
  const readColor = mock(() =>
    Promise.resolve({ blue: 0.5, green: 0.6, red: 0.7 }),
  );
  let readable = true;
  render(
    <App
      chooser={chooser}
      desk={desk}
      files={{
        read: () =>
          Promise.resolve(readable ? Ok(new Uint8Array([1])) : Err(NO_FILE)),
      }}
      maker={service}
      readColor={readColor}
      service={service}
      store={store}
    />,
  );
  return {
    chooser,
    desk,
    readColor,
    service,
    store,
    unread: () => {
      readable = false;
    },
    user: userEvent.setup(),
  };
};

/** What acts as the user. */
export type User = ReturnType<typeof userEvent.setup>;

/** Presses the button `name`, once it is there. */
export const press = async (user: User, name: string | RegExp) => {
  await user.click(await screen.findByRole("button", { name }));
};
