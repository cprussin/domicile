import {
  WEBVIEW_LOADING_CHANGE_EVENT,
  WEBVIEW_PAGE_CHANGE_EVENT,
} from "@domicile-desktop/sdk/webview-element";

import { until } from "./until";

/** What a view that asks for a login loads first: it needs a page to ask on. */
export const EMPTY_PAGE = "about:blank";

/** Resolves once `view` has loaded its {@link EMPTY_PAGE}. */
export const readyToAsk = (
  view: HTMLWebViewElement,
  signal: AbortSignal,
): Promise<void> =>
  until(
    (changed) => {
      view.addEventListener(WEBVIEW_PAGE_CHANGE_EVENT, changed);
      view.addEventListener(WEBVIEW_LOADING_CHANGE_EVENT, changed);
      return () => {
        view.removeEventListener(WEBVIEW_PAGE_CHANGE_EVENT, changed);
        view.removeEventListener(WEBVIEW_LOADING_CHANGE_EVENT, changed);
      };
    },
    () => view.url === EMPTY_PAGE && !view.loading,
    signal,
  );
