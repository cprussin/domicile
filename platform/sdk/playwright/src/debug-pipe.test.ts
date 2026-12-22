import { describe, expect, it } from "bun:test";
import { openDebugPipe } from "./debug-pipe.ts";
import { FakeDomicile } from "./domicile.fixture.ts";

describe("openDebugPipe", () => {
  it("asks to be let in by name, and says which session it is", async () => {
    const { domicile, seat } = await letIn();

    expect(domicile.ran).toStrictEqual(["debug-pipe Test"]);
    expect(seat.session).toBe(4);
  });

  it("asks for the shell's page when told to", async () => {
    const { domicile } = await letIn({ shell: true });

    expect(domicile.ran).toStrictEqual(["debug-pipe --shell Test"]);
  });

  it("rejects with why it wasn't let in", async () => {
    const domicile = new FakeDomicile();
    const pipe = openDebugPipe(domicile, OPTIONS);
    domicile.end("agents.debugging is off");

    await expect(pipe).rejects.toThrow("agents.debugging is off");
  });

  it("carries messages both ways, and says when it closed", async () => {
    const { domicile, transport } = await letIn();
    const closed: (string | undefined)[] = [];
    transport.onclose = (why) => closed.push(why);
    let answers = 0;
    transport.onmessage = () => {
      answers += 1;
    };

    transport.send({ id: 1, method: "Browser.getVersion" });
    domicile.print({ id: 1, result: { product: "Domicile" } });
    domicile.end("the desktop stopped this script");

    expect(domicile.said).toStrictEqual([
      { id: 1, method: "Browser.getVersion" },
    ]);
    expect(answers).toBe(1);
    expect(closed).toStrictEqual(["the desktop stopped this script"]);
  });

  it("hears of a window it opens, attached before the answer", async () => {
    const { domicile, transport } = await letIn();
    let messages = 0;
    transport.onmessage = () => {
      messages += 1;
    };

    transport.send({ id: 1, method: "Target.createTarget" });
    domicile.print({
      method: "Target.attachedToTarget",
      params: {
        sessionId: "S",
        targetInfo: { targetId: "T", type: "webview", url: "" },
      },
    });
    expect(messages).toBe(0);
    domicile.print({ id: 1, result: { targetId: "T", window: "w1" } });

    expect(messages).toBe(1);
  });
});

const OPTIONS = { everyWindow: false, name: "Test", shell: false };

/** A script let in as session 4. */
const letIn = async (options: { shell?: boolean } = {}) => {
  const domicile = new FakeDomicile();
  const opening = openDebugPipe(domicile, { ...OPTIONS, ...options });
  domicile.print({ session: 4, type: "desk" });
  return { domicile, ...(await opening) };
};
