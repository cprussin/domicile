import { describe, expect, it } from "bun:test";
import { FakeDesktop, fakeListening } from "@domicile-desktop/sdk/fake-desktop";
import { ResizeEdge, WindowRequest } from "@domicile-desktop/sdk/window-state";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, render } from "@testing-library/react";

import { useWindowRequests } from "./window-requests";

const shell = async () => {
  const fake = new FakeDesktop();
  const requests = fakeListening<WindowRequest>();
  fake.answer("windows.requests", requests.answer);
  const heard: unknown[][] = [];
  const Shell = () => {
    useWindowRequests({
      onDrag: (...of) => {
        heard.push(["drag", ...of]);
      },
      onFullscreen: (...of) => {
        heard.push(["fullscreen", ...of]);
      },
      onMaximize: (...of) => {
        heard.push(["maximize", ...of]);
      },
      onMinimize: (...of) => {
        heard.push(["minimize", ...of]);
      },
    });
    return undefined;
  };
  render(
    <FakeDomicile fake={fake}>
      <Shell />
    </FakeDomicile>,
  );
  const say = async (request: WindowRequest) => {
    await act(async () => {
      requests.say(request);
      await Bun.sleep(0);
    });
  };
  await act(async () => {
    await Bun.sleep(0);
  });
  return { heard, say };
};

const press = (type: string) => {
  document.body.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      clientX: 3,
      clientY: 4,
      pointerId: 9,
    }),
  );
};

describe("useWindowRequests", () => {
  it("hears what a client asks of its window", async () => {
    const { heard, say } = await shell();
    await say(WindowRequest.Maximize("a"));
    await say(WindowRequest.Unmaximize("a"));
    await say(WindowRequest.Fullscreen("a", undefined));
    await say(WindowRequest.Unfullscreen("a"));
    await say(WindowRequest.Minimize("a"));
    expect(heard).toEqual([
      ["maximize", "app:a", true],
      ["maximize", "app:a", false],
      ["fullscreen", "app:a", true],
      ["fullscreen", "app:a", false],
      ["minimize", "app:a"],
    ]);
  });

  it("drags from the press the client gave up, while it is held", async () => {
    const { heard, say } = await shell();
    press("pointerdown");
    await say(WindowRequest.Move("a"));
    await say(WindowRequest.Resize("a", ResizeEdge.Left));
    press("pointerup");
    await say(WindowRequest.Move("a"));
    const at = { pointerId: 9, x: 3, y: 4 };
    expect(heard).toEqual([
      ["drag", "app:a", at, undefined],
      ["drag", "app:a", at, ResizeEdge.Left],
    ]);
  });
});
