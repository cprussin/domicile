import { describe, expect, it, mock } from "bun:test";
import { Ok } from "@cprussin/option-result";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { ColorCard } from "./ColorCard";
import type { User } from "./fake-app";
import { press, renderApp } from "./fake-app";
import { fakeService } from "./fake-scanner";
import type { PageFiles } from "./page-files";
import type { ScannedCard } from "./scan-job";
import type { ScannerService } from "./scanner-service";
import type { Failure } from "./trouble";
import { failureOf } from "./trouble";
import { useColorCard } from "./useColorCard";

const DATA = "/home/me/R190808.txt";

const SCANNED: ScannedCard = {
  dpi: 300,
  page: { height: 200, path: "/pages/raw.png", width: 200 },
};

const FILES: PageFiles = {
  read: () => Promise.resolve(Ok(new Uint8Array([1]))),
};

type Props = {
  service: ScannerService;
  scan: () => Promise<ScannedCard | undefined>;
  onMade: (path: string) => void;
};

/** The card's dialog, without the page it opens over. */
const Matching = ({ onMade, scan, service }: Props) => {
  const [open, setOpen] = useState(true);
  const [failure, setFailure] = useState<Failure>();
  const card = useColorCard({
    chooseCardData: () => Promise.resolve(DATA),
    onFailure: (error, doing) => {
      setFailure(failureOf(error, doing, "Try again."));
    },
    onMade,
    scanCard: scan,
    service,
  });
  return (
    <>
      <button
        onClick={() => {
          setOpen(true);
        }}
        type="button"
      >
        Open
      </button>
      <ColorCard
        card={card}
        failure={failure}
        files={FILES}
        onClose={() => {
          card.leave();
          setOpen(false);
        }}
        onDismiss={() => {
          setFailure(undefined);
        }}
        open={open}
        suggestedName="Epson ET-3760, color card"
      />
    </>
  );
};

const openCard = async (
  over: Partial<ScannerService> = {},
  scan: Props["scan"] = () => Promise.resolve(SCANNED),
) => {
  const given = {
    onMade: mock((_path: string) => undefined),
    service: fakeService(over),
  };
  render(<Matching {...given} scan={scan} />);
  const user = userEvent.setup();
  await startScan(user);
  return { ...given, user };
};

/** Scans the card, once its data file is chosen. */
const startScan = async (user: User) => {
  await press(user, "Choose a file…");
  await screen.findByText("R190808.txt");
  await press(user, "Scan card");
};

/** Scans the card, up to where its corners show. */
const lineUp = async (over: Partial<ScannerService> = {}) => {
  const card = await openCard(over);
  await screen.findByRole("heading", { name: "Line up the card" });
  return card;
};

describe(ColorCard, () => {
  it("makes a profile from a card", async () => {
    const { onMade, service, user } = await lineUp();
    // As the scanner sees it: in color, on the whole glass.
    expect(service.findCard).toHaveBeenCalledWith(SCANNED.page.path, DATA);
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
      expect(onMade).toHaveBeenCalledWith("/profiles/Glass.icc");
    });
    expect(service.makeProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        data: DATA,
        from: SCANNED.page.path,
        name: "Glass",
      }),
    );
    expect(service.remove).toHaveBeenCalledWith([
      SCANNED.page.path,
      "/pages/1.png",
    ]);
  });

  it("measures where the corners are put", async () => {
    const { service, user } = await lineUp({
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
    const { user } = await lineUp({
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

  it("forgets a scan that ends after it is closed", async () => {
    const scanned = Promise.withResolvers<ScannedCard>();
    const { service, user } = await openCard({}, () => scanned.promise);
    await press(user, "Close");
    scanned.resolve(SCANNED);
    await waitFor(() => {
      expect(service.remove).toHaveBeenCalledWith([
        SCANNED.page.path,
        "/pages/1.png",
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await press(user, "Open");
    expect(
      await screen.findByRole("heading", { name: "Match with a color card" }),
    ).toBeInTheDocument();
  });

  it("scans by the profile made", async () => {
    const { user } = renderApp();
    await press(user, /^Advanced/);
    await press(user, "Start Match with a color card");
    await startScan(user);
    await press(user, "Measure");
    await press(user, "Save and use");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(
      screen.getByRole("combobox", { name: "Scanner profile" }),
    ).toHaveTextContent("Epson ET-3760, color card");
  });
});
