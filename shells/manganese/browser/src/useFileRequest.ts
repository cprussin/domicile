import { WEBVIEW_FILE_CHOOSER_EVENT } from "@domicile-desktop/sdk/webview-element";
import type { FileRequest } from "@domicile-desktop/sdk-component-library/file-request";
import { useEffect, useRef, useState } from "react";
import { fileRequestOf } from "./file-request";

/**
 * A pending request with a serial number, so each new request remounts the
 * picker instead of keeping the last one's input.
 */
export type HeldRequest = FileRequest & { serial: number };

/**
 * The file request the page in `view` is waiting on, if any, listing
 * browsing `folders`.
 *
 * `preventDefault()` claims the request; the engine cancels unclaimed ones
 * when dispatch returns (see `WEBVIEW_FILE_CHOOSER_EVENT`). An unknown mode
 * throws before claiming, so the engine cancels it.
 *
 * One is shown at a time: a page that starts several downloads at once asks
 * about each, and each waits for the ones before it. Answering the request
 * shows the next. Unmounting cancels them all, so the page does not wait
 * forever.
 *
 * `view` is `null` when missing, as React's callback refs provide.
 */
export const useFileRequest = (
  view: HTMLElement | null,
  folders: FileRequest["folders"],
): HeldRequest | undefined => {
  const [asking, setAsking] = useState<HeldRequest | undefined>(undefined);
  // The pending requests, oldest first, in a ref because two can arrive before
  // a render. State drives rendering; these are what get canceled.
  const waiting = useRef<readonly HeldRequest[]>([]);
  const asked = useRef(0);

  useEffect(() => {
    if (view === null) {
      return undefined;
    } else {
      const took = (event: DomicileFileChooserEvent) => {
        const request = fileRequestOf(event, folders);
        event.preventDefault();
        asked.current += 1;
        const settled = () => {
          waiting.current = waiting.current.filter((other) => other !== held);
          setAsking(waiting.current[0]);
        };
        const held: HeldRequest = {
          ...request,
          cancel: () => {
            settled();
            request.cancel();
          },
          choose: (paths) => {
            settled();
            request.choose(paths);
          },
          serial: asked.current,
        };
        waiting.current = [...waiting.current, held];
        setAsking(waiting.current[0]);
      };
      view.addEventListener(WEBVIEW_FILE_CHOOSER_EVENT, took);
      return () => {
        view.removeEventListener(WEBVIEW_FILE_CHOOSER_EVENT, took);
        for (const request of waiting.current) {
          request.cancel();
        }
      };
    }
  }, [view, folders]);

  return asking;
};
