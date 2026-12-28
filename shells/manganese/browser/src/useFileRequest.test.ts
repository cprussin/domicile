import { describe, expect, it } from "bun:test";
import { WEBVIEW_FILE_CHOOSER_EVENT } from "@domicile-desktop/sdk/webview-element";
import { ChooserMode } from "@domicile-desktop/sdk-component-library/file-request";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { act, renderHook } from "@testing-library/react";
import { useFileRequest } from "./useFileRequest";

/**
 * A fake engine file chooser event, recording its answers in order. Built by
 * hand because the test DOM lacks the engine's event type; cancelable because
 * claiming it is `preventDefault()`.
 */
const asks = (
  view: HTMLElement,
  mode: string,
  answers: string[],
): DomicileFileChooserEvent => {
  const event = Object.assign(
    new Event(WEBVIEW_FILE_CHOOSER_EVENT, { cancelable: true }),
    {
      accept: [],
      cancel: () => {
        answers.push(`cancel ${mode}`);
      },
      choose: (paths: readonly string[]) => {
        answers.push(`choose ${mode} ${paths.join(",")}`);
      },
      currentFolder: "",
      home: "/home/someone",
      mode,
      origin: "",
      suggestedName: "",
      types: () => [],
    },
  );
  act(() => {
    view.dispatchEvent(event);
  });
  return event;
};

/** Folders the picker never browses here. */
const NO_FOLDERS: Folders = {
  create: () => {
    throw new Error("unexpected create");
  },
  list: () => Promise.resolve([]),
  userFolders: () => Promise.resolve([]),
  watch: () => () => undefined,
};

describe("useFileRequest", () => {
  // The engine cancels unclaimed requests when dispatch returns.
  it("takes the page's question", () => {
    const view = document.createElement("webview");
    const { result } = renderHook(() => useFileRequest(view, NO_FOLDERS));

    const event = asks(view, "open", []);

    expect(event.defaultPrevented).toBe(true);
    expect(result.current?.mode).toBe(ChooserMode.Open);
  });

  it("answers it once, and has no question left", () => {
    const view = document.createElement("webview");
    const answers: string[] = [];
    const { result } = renderHook(() => useFileRequest(view, NO_FOLDERS));
    asks(view, "open", answers);

    act(() => {
      result.current?.choose(["notes.txt"]);
    });

    expect(answers).toStrictEqual(["choose open notes.txt"]);
    expect(result.current).toBeUndefined();
  });

  it("has no question left once it is canceled either", () => {
    const view = document.createElement("webview");
    const answers: string[] = [];
    const { result } = renderHook(() => useFileRequest(view, NO_FOLDERS));
    asks(view, "open", answers);

    act(() => {
      result.current?.cancel();
    });

    expect(answers).toStrictEqual(["cancel open"]);
    expect(result.current).toBeUndefined();
  });

  // Only one picker can show, and a page may start several downloads at once.
  it("asks a second question once the first is answered", () => {
    const view = document.createElement("webview");
    const answers: string[] = [];
    const { result } = renderHook(() => useFileRequest(view, NO_FOLDERS));

    asks(view, "open", answers);
    const first = result.current;
    asks(view, "save", answers);

    expect(answers).toStrictEqual([]);
    expect(result.current).toBe(first);

    act(() => {
      result.current?.choose(["notes.txt"]);
    });
    expect(result.current?.mode).toBe(ChooserMode.Save);

    act(() => {
      result.current?.cancel();
    });
    expect(answers).toStrictEqual(["choose open notes.txt", "cancel save"]);
    expect(result.current).toBeUndefined();
  });

  // Otherwise the page would wait forever.
  it("cancels every question it was holding when it goes", () => {
    const view = document.createElement("webview");
    const answers: string[] = [];
    const { unmount } = renderHook(() => useFileRequest(view, NO_FOLDERS));
    asks(view, "open", answers);
    asks(view, "save", answers);

    unmount();

    expect(answers).toStrictEqual(["cancel open", "cancel save"]);
  });

  it("asks nothing of a window with no view yet", () => {
    const { result } = renderHook(() => useFileRequest(null, NO_FOLDERS));

    expect(result.current).toBeUndefined();
  });
});
