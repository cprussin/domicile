/// <reference types="@domicile-desktop/sdk-react/elements" />

// A browser window's page, and the views its app lays over it, filling the box
// it is in.

import type { BrowserWindow } from "@domicile-desktop/sdk/desktop/browser";
import type { CSSProperties, RefCallback } from "react";

import { useBrowserViews } from "./browser-lists";
import type { PageWindow } from "./open-window";

type Props = {
  window: PageWindow;
  /** Gets the page's element, for the hooks that follow it. */
  onView: RefCallback<HTMLWebViewElement>;
  /** Whether the user is dragging the window's edge. */
  resizing: boolean;
  /** Whether the page is anywhere the user can see. */
  seen: boolean;
};

/** Fills the nearest positioned ancestor, in `[data-surface]`s to style. */
export const PageView = ({ onView, resizing, seen, window }: Props) => {
  const views = useBrowserViews();
  const shared = {
    resizing: resizing ? "" : undefined,
    style: FILL,
    unseen: seen ? undefined : "",
  };
  return (
    <>
      <div data-surface="" style={SURFACE}>
        <webview {...shared} ref={onView} window={window.ref} />
      </div>
      {views
        .filter(({ parent }) => parent === window.ref)
        .map((view) => (
          <div data-surface="" key={view.id} style={placeOf(view)}>
            <webview {...shared} window={view.id} />
          </div>
        ))}
    </>
  );
};

const SURFACE: CSSProperties = { inset: 0, position: "absolute" };

const FILL: CSSProperties = { display: "flex", height: "100%", width: "100%" };

const placeOf = ({
  height,
  isHidden,
  width,
  x,
  y,
}: BrowserWindow): CSSProperties => ({
  height,
  left: x,
  position: "absolute",
  top: y,
  // A page draws only while laid out, so a hidden one keeps its box.
  visibility: isHidden ? "hidden" : "visible",
  width,
});
