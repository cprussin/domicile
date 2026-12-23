import { describe, expect, it, mock } from "bun:test";
import { Ok } from "@cprussin/option-result";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { AddFilm } from "./AddFilm";
import { press, renderApp } from "./fake-app";
import { fakeService, fakeStorage, scannerOption } from "./fake-scanner";
import type { Film } from "./films";
import { Glass } from "./Glass";
import type { PageFiles } from "./page-files";
import type { ScannerService } from "./scanner-service";
import type { Settings } from "./settings";
import { DOCUMENT } from "./settings";
import { storeIn } from "./store";
import { AddingFilm, useAddFilm } from "./useAddFilm";

/** A strip of film 200 millimeters square, previewed. */
const GLASS = { height: 200, width: 200 };
const PREVIEW = {
  boxes: [],
  dpi: 75,
  glass: GLASS,
  page: { height: 590, path: "/pages/film.png", width: 590 },
  region: { ...GLASS, x: 0, y: 0 },
};
const FRAME = { angle: 0, height: 24, id: 1, width: 36, x: 40, y: 40 };
const FILES: PageFiles = {
  read: () => Promise.resolve(Ok(new Uint8Array([1]))),
};

type Props = {
  service: ScannerService;
  onChange: (settings: Partial<Settings>) => void;
  onFilm: (film: Film) => void;
};

/** The glass with a film being added, without the rest of the page. */
const Bed = ({ onChange, onFilm, service }: Props) => {
  const [settings, setSettings] = useState<Settings>({
    ...DOCUMENT,
    source: "film",
  });
  const film = useAddFilm({
    change: (changed) => {
      onChange(changed);
      setSettings((all) => ({ ...all, ...changed }));
    },
    onFilm,
    reader: {
      files: FILES,
      preview: PREVIEW,
      readColor: () => Promise.resolve({ blue: 0.5, green: 0.6, red: 0.7 }),
      service,
      settings,
    },
    selected: FRAME,
    settings,
  });
  return (
    <>
      <button
        onClick={() => {
          film.start();
        }}
        type="button"
      >
        Start
      </button>
      {film.adding !== undefined && (
        <AddFilm
          adding={film.adding}
          onCancel={film.stop}
          onSave={film.save}
          previewed
        />
      )}
      <Glass
        boxes={[FRAME]}
        files={FILES}
        glass={GLASS}
        lamp={undefined}
        onDraw={mock()}
        onPick={film.adding === AddingFilm.Clicking ? film.click : undefined}
        onSelect={mock()}
        pictures={new Map()}
        preview={PREVIEW}
        selected={FRAME}
        zoom={1}
      />
    </>
  );
};

/** A film being added, up to picking a clear part of it. */
const startFilm = async () => {
  const given = {
    onChange: mock((_settings: Partial<Settings>) => undefined),
    onFilm: mock((_film: Film) => undefined),
    service: fakeService(),
  };
  render(<Bed {...given} />);
  const user = userEvent.setup();
  await press(user, "Start");
  return { ...given, user };
};

/** A film being added, up to naming it. */
const clickClearFilm = async () => {
  const bed = await startFilm();
  const glass = screen.getByTestId("glass");
  glass.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
  fireEvent.pointerDown(glass, { clientX: 190, clientY: 5, pointerId: 1 });
  await screen.findByRole("textbox", { name: "Film name" });
  return bed;
};

/** The app, about to scan film by a scanner with a light for it. */
const openFilm = async (given: Parameters<typeof renderApp>[1] = {}) => {
  const options = [
    scannerOption("source", {
      limits: { type: "texts", values: ["Flatbed", "Transparency Unit"] },
      value: { text: "Flatbed", type: "text" },
    }),
  ];
  const app = renderApp(
    {
      open: () => Promise.resolve(options),
      refresh: () => Promise.resolve(options),
      set: () => Promise.resolve(options),
    },
    given,
  );
  await app.user.click(await screen.findByRole("radio", { name: "Film" }));
  return app;
};

describe(AddFilm, () => {
  it("saves a film by its clear part, and scans by it", async () => {
    const { onChange, onFilm, user } = await clickClearFilm();
    await user.keyboard("Gold 200{Enter}");
    expect(onFilm).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "negative",
        levels: expect.objectContaining({
          blue: expect.objectContaining({ black: 0.5 }),
          green: expect.objectContaining({ black: 0.6 }),
          red: expect.objectContaining({ black: 0.7 }),
        }),
        name: "Gold 200",
      }),
    );
    const [film] = onFilm.mock.lastCall ?? [];
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ levels: film?.levels, stock: film?.id }),
    );
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("picks the clear part from the keyboard", async () => {
    const { service, user } = await startFilm();
    expect(screen.getByRole("button", { name: "Spot to pick" })).toHaveFocus();
    await user.keyboard("{Shift>}{ArrowLeft>30/}{/Shift}");
    await user.keyboard("{ArrowRight}{ArrowRight}{Enter}");
    await screen.findByRole("textbox", { name: "Film name" });
    // A square millimeter, two from the left of the glass's 200.
    expect(service.develop).toHaveBeenCalledWith(
      PREVIEW.page.path,
      expect.objectContaining({
        area: expect.objectContaining({
          width: expect.closeTo(1 / 200, 4),
          x: expect.closeTo(1.5 / 200, 4),
        }),
      }),
      expect.anything(),
    );
  });

  it("puts the tones back when the film isn't kept", async () => {
    const { onChange, onFilm, user } = await clickClearFilm();
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ fix: false }),
    );
    await press(user, "Cancel");
    const { fix, levels, stock } = DOCUMENT;
    expect(onChange).toHaveBeenLastCalledWith({ fix, levels, stock });
    expect(onFilm).not.toHaveBeenCalled();
  });

  it("starts from the film stocks, and waits for a preview", async () => {
    const { user } = await openFilm();
    await user.click(screen.getByRole("combobox", { name: "Film stock" }));
    await user.click(
      await screen.findByRole("option", { name: "Add a film…" }),
    );
    expect(screen.getByText(/^Press Preview/)).toBeInTheDocument();
  });

  it("is a stock until it is removed", async () => {
    const storage = fakeStorage();
    const { films } = storeIn(storage, true);
    const { levels } = DOCUMENT;
    films.write([{ id: "gold", kind: "negative", levels, name: "Gold 200" }]);
    const { user } = await openFilm({ storage });
    await user.click(screen.getByRole("combobox", { name: "Film stock" }));
    await user.click(await screen.findByRole("option", { name: "Gold 200" }));
    await press(user, /^Remove/);
    expect(films.read()).toEqual([]);
  });
});
