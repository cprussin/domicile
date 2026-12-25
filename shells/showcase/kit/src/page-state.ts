// What a browser window's toolbar shows and does.

import { typedAddress } from "@domicile-desktop/manganese-address/typed-address";
import { useHistoryAvailability } from "@domicile-desktop/manganese-browser/useHistoryAvailability";
import { useLoading } from "@domicile-desktop/manganese-browser/useLoading";
import { useShownPage } from "@domicile-desktop/manganese-browser/useShownPage";
import { useCallback, useState } from "react";

export type PageState = {
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  /** Go to a typed address, or search for typed words. */
  visit: (typed: string) => void;
  /** Goes up each time the user asks to type an address. */
  addressAsks: number;
  askForAddress: () => void;
};

export const usePageState = (view: HTMLWebViewElement | null): PageState => {
  const history = useHistoryAvailability(view);
  const { url } = useShownPage(view);
  const [addressAsks, setAddressAsks] = useState(0);
  return {
    ...history,
    addressAsks,
    askForAddress: useCallback(() => {
      setAddressAsks((asks) => asks + 1);
    }, []),
    goBack: () => {
      view?.goBack();
    },
    goForward: () => {
      view?.goForward();
    },
    loading: useLoading(view),
    reload: () => {
      view?.reload();
    },
    url,
    visit: (typed) => {
      const address = typedAddress(typed);
      if (address !== undefined && view !== null) {
        view.src = address.url;
        view.focus();
      }
    },
  };
};

/** `url` as an address bar shows it: without its scheme or trailing slash. */
export const shownAddress = (url: string): string =>
  url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
