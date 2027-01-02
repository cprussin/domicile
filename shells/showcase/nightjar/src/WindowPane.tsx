import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import type { ResizeEdge } from "@domicile-desktop/sdk/window-state";
import { WindowState } from "@domicile-desktop/sdk/window-state";
import { AddressForm } from "@domicile-desktop/showcase-kit/AddressForm";
import { AppView } from "@domicile-desktop/showcase-kit/AppView";
import type { Press } from "@domicile-desktop/showcase-kit/drag";
import { Handles } from "@domicile-desktop/showcase-kit/Handles";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import { WindowKind } from "@domicile-desktop/showcase-kit/open-window";
import { PagePane } from "@domicile-desktop/showcase-kit/PagePane";
import { privateMark } from "@domicile-desktop/showcase-kit/private-mark";

type Props = {
  window: OpenWindow;
  /** Its place among its session's panes, from 1. */
  number: number;
  box: Box;
  active: boolean;
  seen: boolean;
  fullscreen: boolean;
  floating: boolean;
  /** A dialog of a fullscreen window, which it is drawn over. */
  overFullscreen: boolean;
  inverted: boolean;
  resizing: boolean;
  ringing: boolean;
  onRang: () => void;
  screen: string;
  onPress: () => void;
  onPull: (edge: ResizeEdge, press: Press) => void;
  onFullscreen: (fullscreen: boolean) => void;
};

export const WindowPane = ({
  active,
  box,
  floating,
  fullscreen,
  inverted,
  number,
  onFullscreen,
  onPress,
  onPull,
  onRang,
  overFullscreen,
  resizing,
  ringing,
  screen,
  seen,
  window,
}: Props) => {
  const { height, width, x, y } = box;
  const name = `${number} ${window.app.name.toLowerCase()}`;
  const barred = window.kind === WindowKind.Page && !window.page.isApp;
  return (
    <section
      aria-label={window.title}
      className="pane"
      data-active={active}
      data-floating={floating}
      data-fullscreen={fullscreen}
      data-inverted={inverted}
      data-over-fullscreen={overFullscreen}
      data-ringing={ringing || window.urgent}
      data-seen={seen}
      data-window={window.id}
      onAnimationEnd={onRang}
      style={{
        height,
        left: x,
        top: y,
        // Its size is kept while it is off screen, so its app never reflows.
        visibility: seen ? undefined : "hidden",
        width,
      }}
    >
      {barred || fullscreen ? undefined : (
        <button
          {...privateMark(window.isPrivate)}
          className="title"
          onClick={onPress}
          type="button"
        >
          {titled(name, window)}
        </button>
      )}
      <div className="inside">
        {window.kind === WindowKind.App ? (
          <div className="app">
            <AppView
              place={[x, y, width, height].join(" ")}
              resizing={resizing}
              seen={seen}
              states={statesOf(fullscreen, floating, resizing)}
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
            toolbar={(page) => (
              <>
                <div className="title">
                  {`${name}: `}
                  <AddressForm page={page} />
                </div>
                <div className="corner">
                  <button
                    disabled={!page.canGoBack}
                    onClick={page.goBack}
                    type="button"
                  >
                    back
                  </button>
                  <button
                    disabled={!page.canGoForward}
                    onClick={page.goForward}
                    type="button"
                  >
                    forward
                  </button>
                  <button onClick={page.reload} type="button">
                    {page.loading ? "loading" : "reload"}
                  </button>
                </div>
              </>
            )}
            window={window}
          />
        )}
      </div>
      {fullscreen || floating ? undefined : (
        <Handles onPull={onPull} reach={4} />
      )}
    </section>
  );
};

/** `name` and the window's title, unless that says no more. */
const titled = (name: string, { app, title }: OpenWindow): string =>
  title.toLowerCase() === app.name.toLowerCase() ? name : `${name}: ${title}`;

const TILED = [
  WindowState.TiledLeft,
  WindowState.TiledRight,
  WindowState.TiledTop,
  WindowState.TiledBottom,
];

const statesOf = (
  fullscreen: boolean,
  floating: boolean,
  resizing: boolean,
): readonly WindowState[] => [
  ...TILED,
  ...(floating || fullscreen ? [] : [WindowState.Maximized]),
  ...(fullscreen ? [WindowState.Fullscreen] : []),
  ...(resizing ? [WindowState.Resizing] : []),
];
