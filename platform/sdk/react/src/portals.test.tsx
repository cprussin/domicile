import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import type { PortalAnswer } from "@domicile-desktop/sdk/portal";
import {
  PortalAnswer as Answer,
  PortalRequest,
} from "@domicile-desktop/sdk/portal";
import { act, render, renderHook, screen } from "@testing-library/react";

import { DomicileProvider } from "./domicile-provider";
import {
  useBoundShortcuts,
  useCapturing,
  usePortalRequests,
  usePortalWallpaper,
} from "./portals";

const access = (id: number) =>
  PortalRequest.Access(
    { appId: `org.example.App${id}`, id, parentAppId: undefined },
    {
      body: "",
      denyLabel: undefined,
      destructive: false,
      grantLabel: "Allow",
      subtitle: "",
      title: "?",
    },
  );

const Shows = () => {
  const capturing = useCapturing();
  const shortcuts = useBoundShortcuts();
  const wallpaper = usePortalWallpaper();
  return (
    <span>
      {capturing === undefined
        ? "waiting"
        : [
            capturing.length,
            shortcuts?.map(({ chord }) => chord).join(","),
            wallpaper?.background,
          ].join(" ")}
    </span>
  );
};

describe("the portal hooks", () => {
  it("are undefined until the compositor's first push, then each push's", () => {
    const fake = new FakeDesktop();
    render(
      <DomicileProvider domicile={fake.domicile}>
        <Shows />
      </DomicileProvider>,
    );
    expect(screen.getByText("waiting")).toBeInTheDocument();

    act(() => {
      fake.set({
        portals: {
          boundShortcuts: [
            { appId: "org.example.App", chord: "Meta+p", id: 3 },
          ],
          capturing: [],
          wallpaper: { background: "/w.png", lockscreen: undefined },
        },
      });
    });

    expect(screen.getByText("0 Meta+p /w.png")).toBeInTheDocument();
  });
});

describe("usePortalRequests", () => {
  it("is empty until the compositor's first push", () => {
    const fake = new FakeDesktop();
    const { result } = renderHook(() => usePortalRequests(fake.domicile));
    expect(result.current).toEqual([]);
  });

  it("lists the open requests oldest first, dropping each once it is gone", () => {
    const fake = new FakeDesktop();
    const { result } = renderHook(() => usePortalRequests(fake.domicile));

    act(() => {
      fake.set({ portals: { requests: [access(1), access(2)] } });
    });
    expect(result.current.map(({ id }) => id)).toEqual([1, 2]);

    act(() => {
      fake.set({ portals: { requests: [access(2)] } });
    });
    expect(result.current.map(({ id }) => id)).toEqual([2]);
  });

  it("binds each request's answer to its id", async () => {
    const fake = new FakeDesktop();
    const { portals } = fake.domicile;
    const answered = new Promise<[number, PortalAnswer]>((resolve) => {
      const domicile = {
        portals: {
          answer: (id: number, answer: PortalAnswer) => {
            resolve([id, answer]);
          },
          on: portals.on,
          get requests() {
            return portals.requests;
          },
        },
      };
      const { result } = renderHook(() => usePortalRequests(domicile));
      act(() => {
        fake.set({ portals: { requests: [access(1), access(2)] } });
      });
      const [, second] = result.current;
      if (second === undefined) {
        throw new Error("the second request is not open");
      } else {
        second.answer(Answer.Access());
      }
    });
    expect(await answered).toEqual([2, Answer.Access()]);
  });
});
