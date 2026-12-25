import type { ResizeEdge } from "@domicile-desktop/sdk/window-state";
import { WindowState } from "@domicile-desktop/sdk/window-state";
import { AddressForm } from "@domicile-desktop/showcase-kit/AddressForm";
import { AppView } from "@domicile-desktop/showcase-kit/AppView";
import type { Press } from "@domicile-desktop/showcase-kit/drag";
import { pressOf } from "@domicile-desktop/showcase-kit/drag";
import type { Screen } from "@domicile-desktop/showcase-kit/floating";
import { Handles } from "@domicile-desktop/showcase-kit/Handles";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import { WindowKind } from "@domicile-desktop/showcase-kit/open-window";
import { PagePane } from "@domicile-desktop/showcase-kit/PagePane";
import { privateMark } from "@domicile-desktop/showcase-kit/private-mark";

import type { WindowCommand } from "./command";
import { Command } from "./command";
import type { Frame } from "./frames";
import { BAR, EDGE, frameBox } from "./frames";

type Props = {
  window: OpenWindow;
  frame: Frame;
  screen: Screen;
  active: boolean;
  /** Its place in the stack. */
  z: number;
  resizing: boolean;
  /** Its bell rang; `onRang` hears its title has flashed. */
  ringing: boolean;
  onRang: () => void;
  /** It just opened: it waits for the zoom boxes to land. */
  arriving: boolean;
  onCommand: (command: WindowCommand) => void;
  onMove: (press: Press) => void;
  onPull: (edge: ResizeEdge, press: Press) => void;
  onFullscreen: (fullscreen: boolean) => void;
};

export const WindowFrame = ({
  active,
  arriving,
  frame,
  onCommand,
  onFullscreen,
  onMove,
  onPull,
  onRang,
  resizing,
  ringing,
  screen,
  window,
  z,
}: Props) => {
  const { fullscreen, shaded, zoomed } = frame;
  const box = frameBox(frame, screen);
  const seen = !shaded || fullscreen;
  // Kept while the window is rolled up, so its app is not asked to shrink.
  const open = frameBox({ ...frame, shaded: false }, screen);
  return (
    <section
      aria-label={window.title}
      className="window"
      data-active={active}
      data-arriving={arriving}
      data-fullscreen={fullscreen}
      data-shaded={!seen}
      data-window={window.id}
      style={{
        height: box.height,
        left: box.x,
        top: box.y,
        width: box.width,
        zIndex: z,
      }}
    >
      {fullscreen ? undefined : (
        // biome-ignore lint/a11y/noStaticElementInteractions: a title bar is dragged; what it does has keys too
        <header
          className="title"
          data-ringing={ringing}
          data-urgent={window.urgent}
          onAnimationEnd={onRang}
          onDoubleClick={() => {
            onCommand(Command.Shade());
          }}
          onPointerDown={(event) => {
            if (event.button === 0) {
              onMove(pressOf(event));
            }
          }}
        >
          <TitleButton
            label="Close"
            onPress={() => {
              onCommand(Command.Close());
            }}
          />
          <span {...privateMark(window.isPrivate)}>{window.title}</span>
          <TitleButton
            label={zoomed ? "Shrink" : "Fill the screen"}
            onPress={() => {
              onCommand(Command.Zoom());
            }}
          />
        </header>
      )}
      <div
        className="content"
        style={{
          height: open.height - (fullscreen ? 0 : BAR + EDGE),
          visibility: seen ? undefined : "hidden",
        }}
      >
        {window.kind === WindowKind.App ? (
          <div className="app">
            <AppView
              place={[box.x, box.y, box.width, box.height].join(" ")}
              resizing={resizing}
              seen={seen}
              states={statesOf(frame, resizing)}
              window={window}
            />
          </div>
        ) : (
          <PagePane
            fullscreen={fullscreen}
            onFullscreen={onFullscreen}
            resizing={resizing}
            screen={screen.name}
            seen={seen}
            toolbar={(page) => (
              <>
                <button
                  aria-label="Back"
                  disabled={!page.canGoBack}
                  onClick={page.goBack}
                  type="button"
                >
                  &lt;
                </button>
                <button
                  aria-label="Forward"
                  disabled={!page.canGoForward}
                  onClick={page.goForward}
                  type="button"
                >
                  &gt;
                </button>
                <AddressForm page={page} />
                <button onClick={page.reload} type="button">
                  {page.loading ? "Loading" : "Reload"}
                </button>
              </>
            )}
            window={window}
          />
        )}
      </div>
      {fullscreen || zoomed || shaded ? undefined : (
        <Handles onPull={onPull} reach={5} />
      )}
    </section>
  );
};

type TitleButtonProps = { label: string; onPress: () => void };

const TitleButton = ({ label, onPress }: TitleButtonProps) => (
  <button
    aria-label={label}
    onClick={onPress}
    onDoubleClick={(event) => {
      event.stopPropagation();
    }}
    onPointerDown={(event) => {
      event.stopPropagation();
    }}
    title={label}
    type="button"
  />
);

/** Our frame is around it, so it draws none of its own. */
const FRAMED = [
  WindowState.TiledLeft,
  WindowState.TiledRight,
  WindowState.TiledTop,
  WindowState.TiledBottom,
];

const statesOf = (
  { fullscreen, zoomed }: Frame,
  resizing: boolean,
): readonly WindowState[] => [
  ...FRAMED,
  ...(zoomed ? [WindowState.Maximized] : []),
  ...(fullscreen ? [WindowState.Fullscreen] : []),
  ...(resizing ? [WindowState.Resizing] : []),
];
