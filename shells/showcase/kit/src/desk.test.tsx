import { describe, expect, it, jest } from "bun:test";
import { APP_FOCUS_RELEASE_REQUESTED_EVENT } from "@domicile-desktop/sdk/app-element";
import { FakeDesktop } from "@domicile-desktop/sdk/fake-desktop";
import { WEBVIEW_FOCUS_REQUEST_EVENT } from "@domicile-desktop/sdk/webview-element";
import { FakeDomicile } from "@domicile-desktop/sdk-react/fake-domicile";
import { act, render } from "@testing-library/react";

import { useBrowserViews } from "./browser-lists";
import type { Desk } from "./desk";
import { useDeskState } from "./desk";
import { WindowKind } from "./open-window";

/** Draws a frame for each window, as a shell does, and shows its desk. */
const Shell = ({ show }: { show: (desk: Desk) => void }) => {
  const desk = useDeskState();
  const views = useBrowserViews();
  show(desk);
  return desk.windows.map((window) => (
    <div data-window={window.id} key={window.id}>
      <p>{window.title}</p>
      {window.kind === WindowKind.Page ? (
        <>
          <input aria-label="Address" />
          {/* An iframe stands in for the page: happy-dom has no <webview>. */}
          <webview tabIndex={-1} window={window.ref} />
          {views
            .filter(({ parent }) => parent === window.ref)
            .map(({ id }) => (
              <webview key={id} tabIndex={-1} window={id} />
            ))}
        </>
      ) : undefined}
    </div>
  ));
};

/** A desk; `before` is what was running when its page loaded. */
const shell = (before: (fake: FakeDesktop) => void = () => undefined) => {
  const fake = new FakeDesktop();
  const shown: Desk[] = [];
  render(
    <FakeDomicile fake={fake}>
      <Shell
        show={(desk) => {
          shown.push(desk);
        }}
      />
    </FakeDomicile>,
  );
  const desk = (): Desk => {
    const last = shown.at(-1);
    if (last === undefined) {
      throw new Error("the shell never rendered");
    } else {
      return last;
    }
  };
  // The compositor says who has the keyboard once a page has caught up.
  act(() => {
    before(fake);
    fake.set({ browser: { windows: [] }, windows: { focused: undefined } });
    fake.emit("windows.focuschange");
  });
  return {
    calls: (name: string) =>
      fake.calls
        .filter(([called]) => called === name)
        .map(([, first]) => first),
    desk,
    fake,
  };
};

/** App window 1 with view 9 over its page, and window 2, which has the keyboard. */
const appWithView = () => {
  const { desk, fake } = shell();
  act(() => {
    fake.openBrowser("https://app.example/");
  });
  const [app] = fake.domicile.browser.windows ?? [];
  if (app === undefined) {
    throw new Error("the app's window is not listed");
  }
  act(() => {
    fake.set({
      browser: { views: [{ ...app, id: "9", isHidden: false, parent: "1" }] },
    });
  });
  act(() => {
    fake.openBrowser("https://example.com/");
  });
  const view = (id: string): HTMLElement => {
    const found = document.querySelector<HTMLElement>(
      `webview[window="${id}"]`,
    );
    if (found === null) {
      throw new Error(`page ${id} is not drawn`);
    } else {
      return found;
    }
  };
  return { desk, view };
};

describe("useDeskState", () => {
  it("gives the keyboard to the first app of a desk that never said who had it", () => {
    jest.useFakeTimers();
    const fake = new FakeDesktop();
    render(
      <FakeDomicile fake={fake}>
        <Shell show={() => undefined} />
      </FakeDomicile>,
    );
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    act(() => {
      fake.appear("one");
    });
    jest.useRealTimers();
    expect(fake.calls).toContainEqual(["windows.focus", "one"]);
  });

  it("lists windows in the order they opened, whichever kind", () => {
    const { desk, fake } = shell();
    act(() => {
      fake.openBrowser("https://example.com/");
    });
    act(() => {
      fake.appear("term");
    });
    expect(desk().windows.map(({ id }) => id)).toEqual(["page:1", "app:term"]);
  });

  it("gives a window that opens the keyboard", () => {
    const { calls, desk, fake } = shell();
    act(() => {
      fake.appear("term");
    });
    expect(calls("windows.focus")).toEqual(["term"]);
    expect(desk().active?.id).toBe("app:term");
  });

  it("leaves the keyboard where it is as a reloaded page lists the windows", () => {
    const { calls, desk } = shell((fake) => {
      fake.appear("term");
    });
    expect(desk().windows).toHaveLength(1);
    expect(desk().active).toBeUndefined();
    expect(calls("windows.focus")).toEqual([]);
  });

  it("opens an agent's window without the keyboard", () => {
    const { calls, desk, fake } = shell();
    act(() => {
      fake.appear("term", { heldBy: "agent-1" });
    });
    expect(calls("windows.focus")).toEqual([]);
    expect(desk().active).toBeUndefined();
  });

  it("puts the keyboard in a page that opens", () => {
    const { calls, desk, fake } = shell();
    act(() => {
      fake.openBrowser("https://example.com/");
    });
    expect(calls("windows.focusShell")).toHaveLength(1);
    expect(desk().active?.id).toBe("page:1");
    expect(document.activeElement?.localName).toBe("webview");
  });

  it("leaves the caret where it was in a page's own frame", () => {
    const { desk, fake } = shell();
    act(() => {
      fake.openBrowser("https://example.com/");
    });
    const address = document.querySelector("input");
    address?.focus();
    act(() => {
      desk().activate("page:1");
    });
    expect(document.activeElement).toBe(address);
  });

  it("follows a click that focused another window", () => {
    const { desk, fake } = shell();
    act(() => {
      fake.appear("a");
    });
    act(() => {
      fake.appear("b");
    });
    act(() => {
      fake.set({ windows: { focused: "a" } });
    });
    expect(desk().active?.id).toBe("app:a");
    expect(desk().recent).toEqual(["app:a", "app:b"]);
  });

  it("gives the last used window the keyboard when the active one closes", () => {
    const { calls, desk, fake } = shell();
    for (const id of ["a", "b", "c"]) {
      act(() => {
        fake.appear(id);
      });
    }
    act(() => {
      desk().activate("app:a");
    });
    act(() => {
      fake.close("a");
    });
    expect(desk().active?.id).toBe("app:c");
    expect(calls("windows.focus").at(-1)).toBe("c");
  });

  it("grants a window that asks for the keyboard", () => {
    const { desk, fake } = shell();
    act(() => {
      fake.appear("a");
    });
    act(() => {
      fake.appear("b");
    });
    act(() => {
      fake.emit("windows.focusrequest", "a");
    });
    expect(desk().active?.id).toBe("app:a");
  });

  it("closes each kind of window its own way", () => {
    const { calls, desk, fake } = shell();
    act(() => {
      fake.appear("a");
    });
    act(() => {
      fake.openBrowser("https://example.com/");
    });
    act(() => {
      desk().close("app:a");
    });
    act(() => {
      desk().close("page:1");
    });
    expect(calls("windows.close")).toEqual(["a"]);
    expect(calls("browser.close")).toEqual(["1"]);
  });

  it("lends the keyboard to a panel, and gives it back", () => {
    const { calls, desk, fake } = shell();
    act(() => {
      fake.appear("a");
    });
    let giveBack = (): void => undefined;
    act(() => {
      giveBack = desk().borrowKeyboard();
    });
    expect(calls("windows.focusShell")).toHaveLength(1);
    act(() => {
      giveBack();
    });
    expect(calls("windows.focus")).toEqual(["a", "a"]);
  });

  it("leaves the keyboard in a panel the user types in as a window opens", () => {
    const { calls, desk, fake } = shell();
    act(() => {
      fake.appear("a");
    });
    const panel = document.createElement("input");
    document.body.append(panel);
    let giveBack = (): void => undefined;
    act(() => {
      giveBack = desk().borrowKeyboard();
      panel.focus();
    });
    act(() => {
      fake.appear("b");
    });
    expect(panel).toHaveFocus();
    expect(calls("windows.focus")).toEqual(["a"]);
    panel.remove();
    act(() => {
      giveBack();
    });
    expect(calls("windows.focus")).toEqual(["a", "b"]);
  });

  it("goes into a window whose view is clicked, and back to that view", () => {
    const { desk, view } = appWithView();
    act(() => {
      view("9").focus();
    });
    expect(desk().active?.id).toBe("page:1");
    act(() => {
      desk().activate("page:2");
    });
    act(() => {
      desk().activate("page:1");
    });
    expect(view("9")).toHaveFocus();
  });

  it("moves the keyboard to a view that asks, without raising its window", () => {
    const { desk, view } = appWithView();
    const ask = () => {
      act(() => {
        view("9").dispatchEvent(
          new Event(WEBVIEW_FOCUS_REQUEST_EVENT, { bubbles: true }),
        );
      });
    };
    ask();
    expect(desk().active?.id).toBe("page:2");
    expect(view("2")).toHaveFocus();
    act(() => {
      desk().activate("page:1");
      view("1").focus();
    });
    ask();
    expect(view("9")).toHaveFocus();
  });

  it("keeps the keyboard in an app whose frame is pressed", () => {
    const { fake } = shell();
    act(() => {
      fake.appear("a", { title: "Notes" });
    });
    const released = (pressed: Element) => {
      const event = new CustomEvent(APP_FOCUS_RELEASE_REQUESTED_EVENT, {
        bubbles: true,
        cancelable: true,
        detail: { appId: "a", pressed },
      });
      document.body.dispatchEvent(event);
      return !event.defaultPrevented;
    };
    const title = document.querySelector("[data-window] p");
    if (title === null) {
      throw new Error("the window has no title");
    }
    expect(released(title)).toBe(false);
    expect(released(document.body)).toBe(true);
  });
});
