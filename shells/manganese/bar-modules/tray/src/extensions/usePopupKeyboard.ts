import { WEBVIEW_GUEST_KEYDOWN_EVENT } from "@domicile-desktop/sdk/webview-element";
import { useEffect, useEffectEvent } from "react";

/**
 * Gives a popup's `<webview>` the keyboard once it is `shown`, as Chrome does,
 * and calls `onClose` for Escape pressed in it.
 *
 * What took focus from the popup's panel while it loaded, such as a lock
 * screen, keeps it. The page has Escape first, so it can close a `<select>`'s
 * list or a dialog of its own. The engine passes on an Escape the page did not
 * use, or did not answer.
 */
export const usePopupKeyboard = (
  view: HTMLWebViewElement | null,
  shown: boolean,
  onClose: () => void,
): void => {
  const pressed = useEffectEvent((key: string) => {
    if (key === "Escape") {
      // First, so a page that hangs puts away a `<select>`'s list before it
      // goes.
      view?.blur();
      onClose();
    }
  });

  useEffect(() => {
    if (view === null) {
      return undefined;
    } else {
      const listener = ({ key }: KeyboardEvent) => {
        pressed(key);
      };
      view.addEventListener(WEBVIEW_GUEST_KEYDOWN_EVENT, listener);
      return () => {
        view.removeEventListener(WEBVIEW_GUEST_KEYDOWN_EVENT, listener);
      };
    }
  }, [view]);

  useEffect(() => {
    if (
      shown &&
      view?.closest("[role=dialog]")?.contains(document.activeElement) === true
    ) {
      view.focus({ preventScroll: true });
    }
  }, [shown, view]);
};
