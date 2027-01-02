"use client";

import { Button } from "@domicile-desktop/sdk-component-library/Button";

import type { MouseEvent } from "react";

import { askDeskToTry } from "../desk/tour-keys";

/**
 * The opening's way to try it: the same panel as the desk's Try it, from a
 * window of the desk, and the page's section elsewhere.
 */
export const TryTonight = ({ where }: { where: "page" | "window" }) => (
  <Button
    href={where === "page" ? "#try" : "/#try"}
    onClick={(event: MouseEvent) => {
      if (where === "window" && askDeskToTry()) {
        event.preventDefault();
      }
    }}
    size="lg"
    variant="accent"
  >
    Try it tonight
  </Button>
);
