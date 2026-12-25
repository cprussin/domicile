import { describe, expect, it } from "bun:test";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import {
  WEBVIEW_DIALOG_EVENT,
  WEBVIEW_GUEST_KEYDOWN_EVENT,
  WEBVIEW_PAGE_CHANGE_EVENT,
} from "@domicile-desktop/sdk/webview-element";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { AddressForm } from "./AddressForm";
import { useDeskState } from "./desk";
import { WindowKind } from "./open-window";
import { PagePane } from "./PagePane";

const reported: unknown[] = [];

const Shell = () =>
  useDeskState().windows.map((window) =>
    window.kind === WindowKind.Page ? (
      <div data-window={window.id} key={window.id}>
        <PagePane
          fullscreen={false}
          onFullscreen={(fullscreen) => {
            reported.push(fullscreen);
          }}
          resizing={false}
          screen={undefined}
          seen
          toolbar={(page) => <AddressForm page={page} />}
          window={window}
        />
      </div>
    ) : undefined,
  );

const page = () => {
  const fake = new FakeDesktop();
  fake.set({ browser: { windows: [] } });
  render(
    <FakeDomicile fake={fake}>
      <Shell />
    </FakeDomicile>,
  );
  act(() => {
    fake.openBrowser("https://example.com/a");
  });
  const view = document.querySelector("webview");
  if (view === null) {
    throw new Error("the page is not drawn");
  }
  const calls: unknown[][] = [];
  Object.assign(view, {
    find: (...of: unknown[]) => {
      calls.push(["find", ...of]);
    },
    stopFinding: () => {
      calls.push(["stopFinding"]);
    },
    url: "https://example.com/a",
  });
  act(() => {
    view.dispatchEvent(new Event(WEBVIEW_PAGE_CHANGE_EVENT));
  });
  return {
    calls,
    press: (key: string) => {
      act(() => {
        view.dispatchEvent(
          new KeyboardEvent(WEBVIEW_GUEST_KEYDOWN_EVENT, {
            ctrlKey: true,
            key,
          }),
        );
      });
    },
    view,
  };
};

describe("PagePane", () => {
  it("is not full screen while its element has yet to say", () => {
    reported.length = 0;
    page();
    expect(reported).toStrictEqual([false]);
  });

  it("shows the page's address, and goes where one is typed", () => {
    const { view } = page();
    const address = screen.getByLabelText("Address");
    expect(address).toHaveValue("example.com/a");
    fireEvent.focus(address);
    expect(address).toHaveValue("https://example.com/a");
    fireEvent.change(address, { target: { value: "nixos.org" } });
    fireEvent.submit(address);
    expect(view.getAttribute("src") ?? view.src).toBe("https://nixos.org");
  });

  it("puts the caret in the address on Ctrl+L", () => {
    const { press } = page();
    press("l");
    expect(screen.getByLabelText("Address")).toHaveFocus();
  });

  it("finds in the page, until Escape", () => {
    const { calls, press } = page();
    press("f");
    const find = screen.getByLabelText("Find in page");
    expect(find).toHaveFocus();
    fireEvent.change(find, { target: { value: "map" } });
    fireEvent.submit(find);
    fireEvent.keyDown(find, { key: "Escape" });
    expect(calls).toEqual([
      ["find", "map", false],
      ["find", "map", false],
      ["stopFinding"],
    ]);
    expect(screen.queryByLabelText("Find in page")).toBeNull();
  });

  it("asks what the page asks over it", () => {
    const { view } = page();
    act(() => {
      view.dispatchEvent(
        Object.assign(new Event(WEBVIEW_DIALOG_EVENT, { cancelable: true }), {
          accept: () => undefined,
          defaultValue: "",
          dialogType: "alert",
          dismiss: () => undefined,
          message: "Hello",
          origin: "https://example.com",
        }),
      );
    });
    expect(screen.getByRole("dialog")).toHaveTextContent("Hello");
  });
});
