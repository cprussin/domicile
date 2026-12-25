import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import type { ResizeEdge } from "@domicile-desktop/sdk/window-state";
import { WindowState } from "@domicile-desktop/sdk/window-state";
import { AddressForm } from "@domicile-desktop/showcase-kit/AddressForm";
import { AppView } from "@domicile-desktop/showcase-kit/AppView";
import type { Press } from "@domicile-desktop/showcase-kit/drag";
import { pressOf } from "@domicile-desktop/showcase-kit/drag";
import { Handles } from "@domicile-desktop/showcase-kit/Handles";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import { WindowKind } from "@domicile-desktop/showcase-kit/open-window";
import { PagePane } from "@domicile-desktop/showcase-kit/PagePane";
import { privateMark } from "@domicile-desktop/showcase-kit/private-mark";
import type { ReactNode } from "react";

type Props = {
  window: OpenWindow;
  /** Where it is on the map. */
  box: Box;
  /** Changes whenever the map moves under the screen. */
  lay: string;
  active: boolean;
  /** Its place in the stack. */
  z: number;
  seen: boolean;
  /** Too small to use: a press anywhere goes to it or drags it. */
  far: boolean;
  fullscreen: boolean;
  resizing: boolean;
  /** Its bell rang; `onRang` hears its sign has shaken. */
  ringing: boolean;
  onRang: () => void;
  screen: string;
  onClose: () => void;
  onFullscreen: (fullscreen: boolean) => void;
  onGo: () => void;
  onMove: (press: Press) => void;
  onPull: (edge: ResizeEdge, press: Press) => void;
};

/** A window on the map, under its sign. */
export const WindowSpot = ({
  active,
  box,
  far,
  fullscreen,
  lay,
  onClose,
  onFullscreen,
  onGo,
  onMove,
  onPull,
  onRang,
  resizing,
  ringing,
  screen,
  seen,
  window,
  z,
}: Props) => {
  const { height, width, x, y } = box;
  const sign = (controls: ReactNode) => (
    <Sign
      onClose={onClose}
      onMove={onMove}
      onRang={onRang}
      ringing={ringing}
      window={window}
    >
      {controls}
    </Sign>
  );
  const barred = window.kind === WindowKind.Page && !window.page.isApp;
  return (
    <section
      aria-label={window.title}
      className="window"
      data-active={active}
      data-fullscreen={fullscreen}
      data-window={window.id}
      style={{ height, left: x, top: y, width, zIndex: z }}
    >
      {barred || fullscreen ? undefined : sign(undefined)}
      {window.kind === WindowKind.App ? (
        <div className="app">
          <AppView
            place={[lay, x, y, width, height].join(" ")}
            resizing={resizing}
            seen={seen}
            states={statesOf(fullscreen, resizing)}
            window={window}
          />
        </div>
      ) : (
        <PagePane
          fullscreen={fullscreen}
          onFullscreen={onFullscreen}
          resizing={resizing}
          screen={screen}
          seen={seen}
          toolbar={(page) =>
            sign(
              <>
                <AddressForm page={page} />
                {page.canGoBack ? (
                  <button onClick={page.goBack} type="button">
                    Back
                  </button>
                ) : undefined}
                {page.canGoForward ? (
                  <button onClick={page.goForward} type="button">
                    Forward
                  </button>
                ) : undefined}
                <button onClick={page.reload} type="button">
                  {page.loading ? "Loading" : "Reload"}
                </button>
              </>,
            )
          }
          window={window}
        />
      )}
      {fullscreen ? undefined : <Handles onPull={onPull} reach={6} />}
      {far ? (
        <button
          aria-label={`Go to ${window.title}`}
          className="veil"
          onClick={onGo}
          onPointerDown={(event) => {
            if (event.button === 0) {
              onMove(pressOf(event));
            }
          }}
          type="button"
        />
      ) : undefined}
    </section>
  );
};

type SignProps = {
  window: OpenWindow;
  ringing: boolean;
  onRang: () => void;
  onClose: () => void;
  onMove: (press: Press) => void;
  /** Between its title and its last button. */
  children: ReactNode;
};

const Sign = ({
  children,
  onClose,
  onMove,
  onRang,
  ringing,
  window,
}: SignProps) => (
  <header
    className="sign"
    data-ringing={ringing || window.urgent}
    onAnimationEnd={onRang}
    onPointerDown={(event) => {
      if (event.button === 0 && !isControl(event.target)) {
        onMove(pressOf(event));
      }
    }}
  >
    <b {...privateMark(window.isPrivate)}>{window.title}</b>
    {window.kind === WindowKind.App && window.app.name !== window.title ? (
      <small>{window.app.name}</small>
    ) : undefined}
    {children}
    <button onClick={onClose} type="button">
      Close
    </button>
  </header>
);

const isControl = (target: EventTarget): boolean =>
  target instanceof Element && target.closest("button, input") !== null;

/** Our edge is around it, so it draws none of its own. */
const FRAMED = [
  WindowState.TiledLeft,
  WindowState.TiledRight,
  WindowState.TiledTop,
  WindowState.TiledBottom,
];

const statesOf = (
  fullscreen: boolean,
  resizing: boolean,
): readonly WindowState[] => [
  ...(fullscreen ? [WindowState.Fullscreen] : FRAMED),
  ...(resizing ? [WindowState.Resizing] : []),
];
