import { describe, expect, it } from "bun:test";
import { FakeDomicile } from "./domicile.fixture.ts";
import { listener } from "./listener.ts";
import { seatOf } from "./seat.ts";

describe("listener", () => {
  it("calls the desk's windows pages, and leaves other targets alone", () => {
    const { heard, print } = listening({ everyWindow: true });
    for (const type of ["webview", "other", "iframe", "page"]) {
      print(attached({ targetId: type, type }));
    }

    expect(heard).toStrictEqual([
      attached({ targetId: "webview", type: "page" }),
      attached({ targetId: "other", type: "page" }),
      attached({ targetId: "iframe", type: "iframe" }),
      attached({ targetId: "page", type: "page" }),
    ]);
  });

  it("lets go of a window the script didn't open, unheard", () => {
    const { heard, print, said } = listening();
    print(attached({ sessionId: "S", targetId: "T" }));
    print({ method: "Page.loadEventFired", params: {}, sessionId: "S" });
    print({ id: said[0]?.id, result: {}, sessionId: "S" });
    print({ method: "Target.detachedFromTarget", params: { sessionId: "S" } });

    expect(said).toMatchObject([
      { method: "Runtime.runIfWaitingForDebugger", sessionId: "S" },
      { method: "Target.detachFromTarget", params: { sessionId: "S" } },
    ]);
    expect(heard).toStrictEqual([]);
  });

  it("lets go of the desktop's own app windows, such as History", () => {
    const { heard, print } = listening();
    print(attached({ targetId: "T", url: "domicile://app-history/" }));

    expect(heard).toStrictEqual([]);
  });

  it("hears of the shell's page, attached only when asked for", () => {
    const { heard, print } = listening();
    const shell = attached({ targetId: "T", url: "domicile://shell/" });
    print(shell);

    expect(heard).toStrictEqual([shell]);
  });

  it("puts the script's keyboard in a window it opened before saying so", async () => {
    const { domicile, heard, print, sent } = listening();
    sent({ id: 2, method: "Target.createTarget" });
    print(attached({ targetId: "T" }));
    domicile.onRun = () => {
      expect(heard).toStrictEqual([attached({ targetId: "T" })]);
    };
    print(opened(2, "T"));
    await settled();

    expect(domicile.ran).toStrictEqual(["focus-window --agent 4 w-T"]);
    expect(heard).toStrictEqual([attached({ targetId: "T" }), opened(2, "T")]);
  });

  it("tells its window from one the user opens meanwhile", async () => {
    const { heard, print, said, sent } = listening();
    const started = { method: "Page.frameStartedLoading", params: {} };
    sent({ id: 2, method: "Target.createTarget" });
    print(attached({ sessionId: "S1", targetId: "the user's" }));
    print({ ...started, sessionId: "S1" });
    print(attached({ sessionId: "S2", targetId: "T" }));
    print({ ...started, sessionId: "S2" });
    expect(said).toStrictEqual([]);
    print(opened(2, "T"));
    await settled();

    expect(heard).toStrictEqual([
      attached({ sessionId: "S2", targetId: "T" }),
      { ...started, sessionId: "S2" },
      opened(2, "T"),
    ]);
    expect(said).toMatchObject([
      { sessionId: "S1" },
      { params: { sessionId: "S1" } },
    ]);
  });

  it("lets go of what it held when the opening fails", () => {
    const { heard, print, said, sent } = listening();
    const refusal = { error: { message: "the desk is locked" }, id: 2 };
    sent({ id: 2, method: "Target.createTarget" });
    print(attached({ targetId: "the user's" }));
    print(refusal);

    expect(heard).toStrictEqual([refusal]);
    expect(said).toHaveLength(2);
  });

  it("closes a window that can't take the keyboard, and fails its opening", async () => {
    const { domicile, heard, print, said, sent } = listening();
    domicile.onRun = () => {
      throw new Error("no such window");
    };
    sent({ id: 2, method: "Target.createTarget" });
    print(opened(2, "T"));
    await settled();

    expect(heard).toStrictEqual([
      { error: { message: "Error: no such window" }, id: 2 },
    ]);
    expect(said).toMatchObject([
      { method: "Target.closeTarget", params: { targetId: "T" } },
    ]);
  });

  it("brings a page to the front with the script's own keyboard", async () => {
    const { domicile, heard, print, sent } = listening();
    sent({ id: 3, method: "Page.bringToFront", sessionId: "S" });
    print({ id: 3, result: { window: "w1" }, sessionId: "S" });
    await settled();

    expect(domicile.ran).toStrictEqual(["focus-window --agent 4 w1"]);
    expect(heard).toStrictEqual([{ id: 3, result: {}, sessionId: "S" }]);
  });

  it("leaves a dialog in the user's own window to them", () => {
    const { heard, print } = listening({ everyWindow: true });
    print(attached({ sessionId: "S", targetId: "T" }));
    heard.length = 0;
    print(dialog("S"));

    expect(heard).toStrictEqual([]);
  });

  it("hears a dialog in a window it opened, and in one that opened", async () => {
    const { heard, print, sent } = listening();
    sent({ id: 2, method: "Target.createTarget" });
    print(attached({ sessionId: "S1", targetId: "T1" }));
    print(opened(2, "T1"));
    await settled();
    print(attached({ openerId: "T1", sessionId: "S2", targetId: "T2" }));
    heard.length = 0;
    print(dialog("S1"));
    print(dialog("S2"));

    expect(heard).toStrictEqual([dialog("S1"), dialog("S2")]);
  });

  it("hears a dialog in another site's frame of a window it opened", async () => {
    const { heard, print, sent } = listening();
    sent({ id: 2, method: "Target.createTarget" });
    print(attached({ sessionId: "S1", targetId: "T1" }));
    print(opened(2, "T1"));
    await settled();
    print({
      ...attached({ sessionId: "S2", targetId: "T2", type: "iframe" }),
      sessionId: "S1",
    });
    heard.length = 0;
    print(dialog("S2"));

    expect(heard).toStrictEqual([dialog("S2")]);
  });
});

/** A listener on session 4, what it says, and what Playwright hears. */
const listening = ({ everyWindow = false } = {}) => {
  const domicile = new FakeDomicile();
  const heard: object[] = [];
  const said: { id?: number }[] = [];
  const { hear, sent } = listener({
    everyWindow,
    say: (message) => {
      said.push(message);
    },
    seat: seatOf(domicile, 4),
    tell: (message) => {
      heard.push(message);
    },
  });
  return {
    domicile,
    heard,
    print: (message: object) => {
      hear(JSON.stringify(message));
    },
    said,
    sent,
  };
};

const attached = ({
  sessionId = "S",
  type = "page",
  url = "https://example.com/",
  ...info
}: {
  openerId?: string;
  sessionId?: string;
  targetId: string;
  type?: string;
  url?: string;
}) => ({
  method: "Target.attachedToTarget",
  params: { sessionId, targetInfo: { type, url, ...info } },
});

const opened = (id: number, targetId: string) => ({
  id,
  result: { targetId, window: `w-${targetId}` },
});

const dialog = (sessionId: string) => ({
  method: "Page.javascriptDialogOpening",
  params: { message: "Really?" },
  sessionId,
});

const settled = () => new Promise((resolve) => setTimeout(resolve));
