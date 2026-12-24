"use client";

import { useEffect, useRef } from "react";

/** What a desk window's page tells the desk when an arrow key is pressed in it. */
type TourMessage = { desk: string; tour: -1 | 1 };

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

/** In a desk window's page, tells the desk around it to step the tour. */
export const tellDesk = (tour: -1 | 1): void => {
  const desk = window.sessionStorage.getItem(DESK);
  if (desk !== null) {
    const message: TourMessage = { desk, tour };
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(message);
    channel.close();
  }
};

/**
 * Calls `onStep` while `active` for each arrow key pressed on the desk, or in
 * one of its windows' pages, which tell it with `tellDesk`.
 */
export const useTourKeys = (
  active: boolean,
  onStep: (step: -1 | 1) => void,
): void => {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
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
