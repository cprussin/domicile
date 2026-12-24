import { describe, expect, it, mock } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { ColorCard } from "./ColorCard";
import type { User } from "./fake-app";
import { press, renderApp } from "./fake-app";
import type { ScannerService } from "./scanner-service";
import { Scanned } from "./scanner-service";

const DATA = "/home/me/R190808.txt";

const start = async (user: User) => {
  await press(user, /^Advanced/);
  await press(user, "Start Match with a color card");
};

/** Scans the card, up to where its corners show. */
const scanCard = async (over: Partial<ScannerService> = {}) => {
  const app = renderApp(over);
  await start(app.user);
  await press(app.user, "Choose a file…");
  await screen.findByText("R190808.txt");
  await press(app.user, "Scan card");
  await screen.findByRole("heading", { name: "Line up the card" });
  return app;
};

describe(ColorCard, () => {
  it("makes a profile from a card and scans by it", async () => {
    const { service, user } = await scanCard();
    // As the scanner sees it: in color, on the whole glass.
    expect(service.findCard).toHaveBeenCalledWith("/pages/1.png", DATA);
    await press(user, "Measure");
    expect(await screen.findByText("0.8")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Before" }));
    expect(screen.getByText("8.1")).toBeInTheDocument();
    const name = screen.getByRole("textbox", { name: "Profile name" });
    expect(name).toHaveValue("Epson ET-3760, color card");
    await user.clear(name);
    await user.type(name, "Glass");
    await press(user, "Save and use");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(service.makeProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        data: DATA,
        from: "/pages/1.png",
        name: "Glass",
      }),
    );
    expect(service.remove).toHaveBeenCalledWith([
      "/pages/1.png",
      "/pages/2.png",
    ]);
    expect(
      screen.getByRole("combobox", { name: "Scanner profile" }),
    ).toHaveTextContent("Glass");
  });

  it("measures where the corners are put", async () => {
    const { service, user } = await scanCard({
      findCard: () => Promise.resolve(undefined),
    });
    expect(screen.getByText(/The card wasn't found/)).toBeInTheDocument();
    const room = screen.getByTestId("card");
    room.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
    room.setPointerCapture = mock();
    const corner = screen.getByRole("button", { name: "Corner by A1" });
    fireEvent.pointerDown(corner, { pointerId: 1 });
    fireEvent.pointerMove(room, { clientX: 20, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(room, { pointerId: 1 });
    fireEvent.pointerMove(room, { clientX: 90, clientY: 90, pointerId: 1 });
    corner.focus();
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    await press(user, "Measure");
    const [card] = (service.measureCard as ReturnType<typeof mock>).mock
      .calls[0] as [{ corners: { x: number; y: number }[] }];
    expect(card.corners[0]?.x).toBeCloseTo(0.15);
    expect(card.corners[0]?.y).toBeCloseTo(0.2);
  });

  it("says what went wrong, over the card", async () => {
    const { user } = await scanCard({
      measureCard: () => Promise.reject(new Error("no light")),
    });
    await press(user, "Measure");
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Can't measure the card",
    );
    await press(user, "Scan again");
    expect(
      await screen.findByRole("heading", { name: "Match with a color card" }),
    ).toBeInTheDocument();
  });

  it("stops the scan when closed, and forgets what it made", async () => {
    const scanned = Promise.withResolvers<Scanned>();
    const cancel = mock();
    const { service, user } = renderApp({
      scan: () => ({ cancel, done: scanned.promise }),
    });
    await start(user);
    await press(user, "Choose a file…");
    await screen.findByText("R190808.txt");
    await press(user, "Scan card");
    await waitFor(() => {
      expect(service.set).toHaveBeenCalled();
    });
    await press(user, "Close");
    // The page was done before the scanner heard.
    scanned.resolve(
      Scanned.Page({ height: 200, path: "/pages/raw.png", width: 200 }),
    );
    await waitFor(() => {
      expect(service.remove).toHaveBeenCalledWith([
        "/pages/raw.png",
        "/pages/1.png",
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await press(user, "Start Match with a color card");
    expect(
      await screen.findByRole("heading", { name: "Match with a color card" }),
    ).toBeInTheDocument();
  });
});
