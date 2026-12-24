"use client";

import { useEffect } from "react";

import { stepFor, tellDesk } from "./tour-keys";

/**
 * In a desk window's page, hands the arrow keys to the desk around it, which
 * steps the tour: a window's page has the keyboard once it's clicked.
 */
export const TourKeys = () => {
  useEffect(() => {
    const pressed = (event: KeyboardEvent) => {
      const tour = stepFor(event);
      if (tour !== undefined) {
        tellDesk(tour);
      }
    };
    document.addEventListener("keydown", pressed);
    return () => {
      document.removeEventListener("keydown", pressed);
    };
  }, []);
  return undefined;
};
