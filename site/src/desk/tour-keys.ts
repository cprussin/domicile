"use client";

import { useEffect, useRef } from "react";

/** What a desk window's page tells the desk when an arrow key is pressed in it. */
type TourMessage = { desk: string; tour: -1 | 1 };
/** What it tells the desk when its way to try Domicile is pressed. */
type TryMessage = { desk: string; tryIt: true };

/** Where the desk listens for its windows' pages, which are this site's. */
const CHANNEL = "domicile-site:tour";
/**
 * The running desk's name, kept for its tab alone: a window's page tells only
 * the desk it's in, not one in another tab.
 */
const DESK = "domicile-site:desk";

/**
 * The tour's step for `event`: ← back, → on, nothing for any other key, a key
 * held with another, or one typed into something editable.
 */
export const stepFor = (event: KeyboardEvent): -1 | 1 | undefined => {
  const target = event.target;
  const editing =
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches("input, textarea, select, [role=textbox]"));
  if (
    editing ||
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return undefined;
  } else if (event.key === "ArrowLeft") {
    return -1;
  } else if (event.key === "ArrowRight") {
    return 1;
  } else {
    return undefined;
  }
};

const isTourMessage = (data: unknown): data is TourMessage =>
  typeof data === "object" &&
  data !== null &&
  "desk" in data &&
  typeof data.desk === "string" &&
  "tour" in data &&
  (data.tour === -1 || data.tour === 1);

const isTryMessage = (data: unknown): data is TryMessage =>
  typeof data === "object" &&
  data !== null &&
  "desk" in data &&
  typeof data.desk === "string" &&
  "tryIt" in data;

/** In a desk window's page, tells the desk around it to step the tour. */
export const tellDesk = (tour: -1 | 1): void => {
  tell((desk): TourMessage => ({ desk, tour }));
};

/** In a desk window's page, opens the desk's Try it; whether there's a desk. */
export const askDeskToTry = (): boolean =>
  tell((desk): TryMessage => ({ desk, tryIt: true }));

/** Tells the desk around this page, if there is one; whether there was. */
const tell = (message: (desk: string) => TourMessage | TryMessage): boolean => {
  const desk = window.sessionStorage.getItem(DESK);
  if (desk !== null) {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(message(desk));
    channel.close();
  }
  return desk !== null;
};

/**
 * Calls `onStep` while `active` for each arrow key pressed on the desk, or in
 * one of its windows' pages, which tell it with `tellDesk`, and `onTry` when
 * one asks with `askDeskToTry`.
 */
export const useTourKeys = (
  active: boolean,
  onStep: (step: -1 | 1) => void,
  onTry: () => void,
): void => {
  const step = useRef(onStep);
  const tryIt = useRef(onTry);
  useEffect(() => {
    step.current = onStep;
    tryIt.current = onTry;
  });
  useEffect(() => {
    if (active) {
      const pressed = (event: KeyboardEvent) => {
        const by = stepFor(event);
        if (by !== undefined) {
          step.current(by);
        }
      };
      const desk = crypto.randomUUID();
      const channel = new BroadcastChannel(CHANNEL);
      channel.addEventListener("message", (event: MessageEvent) => {
        if (isTourMessage(event.data) && event.data.desk === desk) {
          step.current(event.data.tour);
        } else if (isTryMessage(event.data) && event.data.desk === desk) {
          tryIt.current();
        }
      });
      window.sessionStorage.setItem(DESK, desk);
      document.addEventListener("keydown", pressed);
      return () => {
        document.removeEventListener("keydown", pressed);
        channel.close();
        window.sessionStorage.removeItem(DESK);
      };
    }
    return undefined;
  }, [active]);
};
