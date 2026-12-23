import { describe, expect, it, mock } from "bun:test";
import { fireEvent, screen } from "@testing-library/react";
import { AddFilm } from "./AddFilm";
import { press, renderApp } from "./fake-app";
import { scannerOption } from "./fake-scanner";

/** A scanner with a light for film. */
const FILM = [
  scannerOption("source", {
    limits: { type: "texts", values: ["Flatbed", "Transparency Unit"] },
    value: { text: "Flatbed", type: "text" },
  }),
];

/** Adds a film, up to picking a clear part of it. */
const startFilm = async () => {
  const app = renderApp({
    open: () => Promise.resolve(FILM),
    refresh: () => Promise.resolve(FILM),
    set: () => Promise.resolve(FILM),
  });
  const { user } = app;
  await user.click(await screen.findByRole("radio", { name: "Film" }));
  await user.click(screen.getByRole("combobox", { name: "Film stock" }));
  await user.click(await screen.findByRole("option", { name: "Add a film…" }));
  expect(screen.getByText(/^Press Preview/)).toBeInTheDocument();
  await press(user, "Preview");
  await screen.findByText(/^Click a piece of clear film/);
  return app;
};

/** Adds a film, up to naming it. */
const clickClearFilm = async () => {
  const app = await startFilm();
  const glass = screen.getByTestId("glass");
  glass.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
  glass.setPointerCapture = mock();
  fireEvent.pointerDown(glass, { clientX: 190, clientY: 5, pointerId: 1 });
  return app;
};

describe(AddFilm, () => {
  it("saves a film by its clear part, and scans by it", async () => {
    const { store, user } = await clickClearFilm();
    await user.type(
      await screen.findByRole("textbox", { name: "Film name" }),
      "Gold 200{Enter}",
    );
    expect(
      screen.getByRole("combobox", { name: "Film stock" }),
    ).toHaveTextContent("Gold 200");
    const [film] = store.films.read() ?? [];
    expect(film).toMatchObject({
      kind: "negative",
      levels: {
        blue: { black: 0.5 },
        green: { black: 0.6 },
        red: { black: 0.7 },
      },
      name: "Gold 200",
    });
  });

  it("picks the clear part from the keyboard", async () => {
    const { service, user } = await startFilm();
    const spot = screen.getByRole("button", { name: "Spot to pick" });
    expect(spot).toHaveFocus();
    await user.keyboard(
      "{Shift>}{ArrowLeft>30/}{/Shift}{ArrowRight}{ArrowRight}",
    );
    await user.keyboard("{Enter}");
    await screen.findByRole("textbox", { name: "Film name" });
    // A square millimeter, two from the left of the film's 67.73.
    expect(service.develop).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        area: expect.objectContaining({
          width: expect.closeTo(1 / 67.73, 4),
          x: expect.closeTo(1.5 / 67.73, 4),
        }),
      }),
      expect.anything(),
    );
  });

  it("puts the tones back when the film isn't kept", async () => {
    const { store, user } = await clickClearFilm();
    await screen.findByRole("textbox", { name: "Film name" });
    const fix = screen.getByRole("switch", { name: "Fix automatically" });
    expect(fix).not.toBeChecked();
    await press(user, "Cancel");
    expect(fix).toBeChecked();
    expect(store.films.read() ?? []).toEqual([]);
  });
});
