import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import { ownedChords } from "@domicile-desktop/sdk/own-keybindings";
import type { ResizeEdge } from "@domicile-desktop/sdk/window-state";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { usePointerLock } from "@domicile-desktop/sdk-react/pointer-lock";
import { useShellOptions } from "@domicile-desktop/sdk-react/use-shell-options";
import { useBarMenus } from "@domicile-desktop/showcase-kit/bar-menus";
import type { Desk } from "@domicile-desktop/showcase-kit/desk";
import {
  DeskProvider,
  useDesk,
  useDeskState,
} from "@domicile-desktop/showcase-kit/desk";
import type { Press } from "@domicile-desktop/showcase-kit/drag";
import { dragFrom } from "@domicile-desktop/showcase-kit/drag";
import type { Screen } from "@domicile-desktop/showcase-kit/floating";
import {
  NO_LIMITS,
  resized,
  screenOf,
} from "@domicile-desktop/showcase-kit/floating";
import { useInstalledApps } from "@domicile-desktop/showcase-kit/installed-apps";
import { useLaunch } from "@domicile-desktop/showcase-kit/launch";
import { useNotices } from "@domicile-desktop/showcase-kit/notices";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import { WindowKind } from "@domicile-desktop/showcase-kit/open-window";
import { ShellDialogs } from "@domicile-desktop/showcase-kit/ShellDialogs";
import { useScreens } from "@domicile-desktop/showcase-kit/screens";
import { useShellCommands } from "@domicile-desktop/showcase-kit/shell-commands";
import { useVolume } from "@domicile-desktop/showcase-kit/sound";
import { useEscape } from "@domicile-desktop/showcase-kit/useEscape";
import { useKept } from "@domicile-desktop/showcase-kit/useKept";
import {
  useBells,
  useWindowRequests,
} from "@domicile-desktop/showcase-kit/window-requests";
import type { RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AlertBox } from "./AlertBox";
import type { Command } from "./command";
import { COMMANDS, CommandKind, commandOf, STIPPLE_KEYS } from "./command";
import { DesktopIcons } from "./DesktopIcons";
import { FindBox } from "./FindBox";
import type { Frames } from "./frames";
import { frameBox, moved, reachable, toggled, withFrames } from "./frames";
import { LockScreen } from "./LockScreen";
import { keptLook } from "./look";
import { MenuBar } from "./MenuBar";
import { menusOf } from "./menus";
import { NoticeAlert } from "./NoticeAlert";
import { options } from "./options";
import { Sprite } from "./Sprite";
import { LETTER, LOGO, TRASH } from "./sprites";
import { WindowFrame } from "./WindowFrame";
import type { Flight } from "./ZoomBoxes";
import { ZoomBoxes } from "./ZoomBoxes";

/** What is up over the windows, one at a time. */
enum PanelKind {
  Menu,
  Find,
  Letters,
  About,
  Trash,
}

const Panel = {
  About: () => ({ kind: PanelKind.About as const }),
  Find: () => ({ kind: PanelKind.Find as const }),
  Letters: () => ({ kind: PanelKind.Letters as const }),
  /** Menu `name`, on the bar of `screen`. */
  Menu: (name: string, screen: string) => ({
    kind: PanelKind.Menu as const,
    name,
    screen,
  }),
  Trash: () => ({ kind: PanelKind.Trash as const }),
};

type Panel = ReturnType<(typeof Panel)[keyof typeof Panel]>;

const CHORDS = ownedChords(STIPPLE_KEYS);

/** A drag of a window's frame. */
type Drag = {
  id: string;
  /** Where it would be let go, drawn as an outline. */
  outline: Box | undefined;
  resizing: boolean;
  overTrash: boolean;
};

export const Desktop = () => {
  const desk = useDeskState();
  return (
    <DeskProvider value={desk}>
      <Screens desk={desk} />
    </DeskProvider>
  );
};

const Screens = ({ desk }: { desk: Desk }) => {
  const screens = useScreens();
  const [first] = screens;
  // Nothing is placed until there is a screen to place it on.
  return first === undefined ? undefined : (
    <PlacedDesk desk={desk} first={first} screens={screens} />
  );
};

type PlacedDeskProps = {
  desk: Desk;
  first: Screen;
  screens: readonly Screen[];
};

const PlacedDesk = ({ desk, first, screens }: PlacedDeskProps) => {
  const domicile = useDomicile();
  const { activate, active, close, recent, windows } = desk;
  const { clock, startPage } = useShellOptions(domicile, options);
  const [look, setLook] = useKept(keptLook);
  const launch = useLaunch();
  const notices = useNotices();
  const { changeVolume, toggleMuted } = useVolume();
  const [panel, setPanel] = useState<Panel | undefined>(undefined);
  const [ringing, setRinging] = useState<string | undefined>(undefined);
  const [drag, setDrag] = useState<Drag | undefined>(undefined);
  usePointerLock(domicile.windows);

  const [held, setFrames] = useState<Frames>(new Map());
  const drawnIn = (all: Frames) => reachable(all, [first, ...screens]);
  const here =
    screenOf(active && drawnIn(held).get(active.id)?.box, screens) ?? first;
  const kept = withFrames(held, windows, here);
  if (kept !== held) {
    setFrames(kept);
  }
  const frames = drawnIn(kept);
  const screenFor = (id: string): Screen =>
    screenOf(frames.get(id)?.box, screens) ?? first;

  const { arriving, flights, onLanded } = useFlights(
    look.zoomBoxes,
    windows,
    frames,
    here,
  );

  const run = (command: Command, window: OpenWindow | undefined = active) => {
    const id = window?.id;
    setPanel(undefined);
    switch (command.kind) {
      case CommandKind.Terminal: {
        launch.terminal();
        break;
      }
      case CommandKind.Find: {
        setPanel(panel?.kind === PanelKind.Find ? undefined : Panel.Find());
        break;
      }
      case CommandKind.Web: {
        launch.web(command.typed ?? startPage);
        break;
      }
      case CommandKind.Close: {
        if (id !== undefined) {
          close(id);
        }
        break;
      }
      case CommandKind.Zoom: {
        toggle(id, "zoomed");
        break;
      }
      case CommandKind.Shade: {
        toggle(id, "shaded");
        break;
      }
      case CommandKind.Fullscreen: {
        toggle(id, "fullscreen");
        break;
      }
      case CommandKind.Step: {
        const at = windows.findIndex((each) => each.id === active?.id);
        const next = windows.at((at + command.by) % windows.length);
        if (next !== undefined) {
          activate(next.id);
        }
        break;
      }
      case CommandKind.Look: {
        setLook({ shades: command.shades });
        break;
      }
      case CommandKind.Lock: {
        domicile.session.lock();
        break;
      }
      case CommandKind.Volume: {
        changeVolume(command.by);
        break;
      }
      case CommandKind.Mute: {
        toggleMuted();
        break;
      }
    }
  };
  const toggle = (
    id: string | undefined,
    state: "fullscreen" | "shaded" | "zoomed",
    now?: boolean,
  ) => {
    if (id !== undefined) {
      setFrames((was) => toggled(was, id, state, now));
    }
  };
  useShellCommands({
    help: COMMANDS,
    keys: STIPPLE_KEYS,
    parse: commandOf,
    run,
  });

  /** Drags a window by its title, or by `edge`. */
  const startDrag = (
    id: string,
    press: Press,
    edge: ResizeEdge | undefined,
  ) => {
    activate(id);
    const window = windows.find((each) => each.id === id);
    const frame = frames.get(id);
    if (window !== undefined && frame !== undefined && !frame.fullscreen) {
      const from = frameBox({ ...frame, shaded: false }, screenFor(id));
      const limits = window.kind === WindowKind.App ? window.client : NO_LIMITS;
      let box = from;
      let overTrash = false;
      dragFrom(press, {
        onEnd: () => {
          setDrag(undefined);
          if (overTrash) {
            setFrames((was) => moved(was, id, from));
            close(id);
          } else if (box !== from) {
            setFrames((was) => moved(was, id, box));
          }
        },
        onMove: (dx, dy) => {
          box =
            edge === undefined
              ? { ...from, x: from.x + dx, y: from.y + dy }
              : resized(from, edge, dx, dy, limits);
          overTrash =
            edge === undefined && isTrashAt(press.x + dx, press.y + dy);
          setDrag({
            id,
            outline: look.outlines ? box : undefined,
            overTrash,
            resizing: edge !== undefined && !look.outlines,
          });
          if (!look.outlines) {
            setFrames((was) => moved(was, id, box));
          }
        },
      });
    }
  };

  useWindowRequests({
    onDrag: startDrag,
    onFullscreen: (id, fullscreen) => {
      toggle(id, "fullscreen", fullscreen);
    },
    onMaximize: (id, maximized) => {
      toggle(id, "zoomed", maximized);
    },
    onMinimize: (id) => {
      toggle(id, "shaded", true);
    },
  });
  useBells(setRinging);

  const apps = useInstalledApps(panel?.kind === PanelKind.Menu);
  const barMenus = useBarMenus();
  const menus = [
    ...menusOf({
      activate,
      active,
      apps,
      look,
      openApp: launch.app,
      openHome: launch.home,
      run,
      setLook,
      showAbout: () => {
        setPanel(Panel.About());
      },
      windows,
    }),
    ...barMenus.map((menu) => ({ ...menu, added: true })),
  ];

  const drawn = drawnOrder(windows, recent);
  const hidePanel = () => {
    setPanel(undefined);
  };
  return (
    <div className="desk" data-pattern={look.pattern} data-shades={look.shades}>
      {screens.map((screen) => (
        <div
          className="screen"
          key={screen.name}
          style={{
            height: screen.height,
            left: screen.x,
            top: screen.y,
            width: screen.width,
          }}
        >
          <DesktopIcons
            letters={notices.all.length}
            onHome={launch.home}
            onLetters={() => {
              setPanel(Panel.Letters());
            }}
            onTrash={() => {
              setPanel(Panel.Trash());
            }}
            overTrash={drag?.overTrash === true}
          />
        </div>
      ))}
      {windows.flatMap((window) => {
        const frame = frames.get(window.id);
        return frame === undefined
          ? []
          : [
              <WindowFrame
                active={window.id === active?.id}
                arriving={arriving.has(window.id)}
                frame={frame}
                key={window.id}
                onCommand={(command) => {
                  run(command, window);
                }}
                onFullscreen={(fullscreen) => {
                  toggle(window.id, "fullscreen", fullscreen);
                }}
                onMove={(press) => {
                  startDrag(window.id, press, undefined);
                }}
                onPull={(edge, press) => {
                  startDrag(window.id, press, edge);
                }}
                onRang={() => {
                  setRinging(undefined);
                }}
                resizing={drag?.id === window.id && drag.resizing}
                ringing={ringing === window.id}
                screen={screenFor(window.id)}
                window={window}
                z={drawn.indexOf(window.id) + 1}
              />,
            ];
      })}
      {flights.map((flight) => (
        <ZoomBoxes flight={flight} key={flight.id} onLanded={onLanded} />
      ))}
      {drag?.outline === undefined ? undefined : (
        <div
          className="outline"
          style={{
            height: drag.outline.height,
            left: drag.outline.x,
            top: drag.outline.y,
            width: drag.outline.width,
          }}
        />
      )}
      {panel === undefined ? undefined : (
        <div aria-hidden="true" className="under" onPointerDown={hidePanel} />
      )}
      {screens.map((screen) => (
        <div
          className="over"
          key={screen.name}
          style={{ left: screen.x, top: screen.y, width: screen.width }}
        >
          <MenuBar
            menus={menus}
            onOpen={(name) => {
              setPanel(
                name === undefined ? undefined : Panel.Menu(name, screen.name),
              );
            }}
            open={
              panel?.kind === PanelKind.Menu && panel.screen === screen.name
                ? panel.name
                : undefined
            }
            twentyFourHours={clock.twentyFourHours}
          />
        </div>
      ))}
      <div
        className="alerts"
        style={{
          bottom: `calc(100% - ${here.y + here.height}px)`,
          left: here.x,
          width: here.width,
        }}
      >
        {notices.popped.map((notice) => (
          <NoticeAlert
            done={{
              label: "Put away",
              run: () => {
                notices.putAway(notice.id);
              },
            }}
            key={notice.id}
            notice={notice}
          />
        ))}
      </div>
      {panel === undefined || panel.kind === PanelKind.Menu ? undefined : (
        <div
          className="panel"
          style={{
            height: here.height,
            left: here.x,
            top: here.y,
            width: here.width,
          }}
        >
          <PanelBox onDone={hidePanel} panel={panel.kind} />
        </div>
      )}
      <ShellDialogs chords={CHORDS} screen={here.name} />
      <LockScreen screens={screens} />
    </div>
  );
};

type PanelBoxProps = {
  panel: Exclude<PanelKind, PanelKind.Menu>;
  onDone: () => void;
};

const PanelBox = ({ onDone, panel }: PanelBoxProps) => {
  useEscape(onDone);
  switch (panel) {
    case PanelKind.Find: {
      return <FindBox onDone={onDone} />;
    }
    case PanelKind.Letters: {
      return <Letters onDone={onDone} />;
    }
    case PanelKind.About: {
      return (
        <AlertBox picture={<Sprite rows={LOGO} scale={6} />}>
          <h2>Stipple</h2>
          <p>A desktop for Domicile, in one bit.</p>
          <OkButton onDone={onDone} />
        </AlertBox>
      );
    }
    case PanelKind.Trash: {
      return (
        <AlertBox picture={<Sprite rows={TRASH} scale={4} />}>
          <h2>The Trash closes windows.</h2>
          <p>Drag a window here by its title to close it.</p>
          <OkButton onDone={onDone} />
        </AlertBox>
      );
    }
  }
};

const Letters = ({ onDone }: { onDone: () => void }) => {
  const { notifications } = useDomicile();
  const { all } = useNotices();
  return all.length === 0 ? (
    <AlertBox picture={<Sprite rows={LETTER} scale={4} />}>
      <h2>No letters.</h2>
      <p>What your apps have to say is kept here.</p>
      <OkButton onDone={onDone} />
    </AlertBox>
  ) : (
    <div className="letters">
      {all.toReversed().map((notice) => (
        <NoticeAlert
          done={{
            label: "Throw away",
            run: () => {
              notifications.dismiss([notice.id]);
            },
          }}
          key={notice.id}
          notice={notice}
        />
      ))}
    </div>
  );
};

const OkButton = ({ onDone }: { onDone: () => void }) => {
  const button = useRef<HTMLButtonElement>(null);
  useBorrowedKeyboard(button);
  return (
    <footer>
      <button onClick={onDone} ref={button} type="button">
        OK
      </button>
    </footer>
  );
};

/** Gives the keyboard to `element` while it is up. */
const useBorrowedKeyboard = (element: RefObject<HTMLElement | null>): void => {
  const { borrowKeyboard } = useDesk();
  useEffect(() => {
    const giveBack = borrowKeyboard();
    element.current?.focus();
    return giveBack;
  }, [borrowKeyboard, element]);
};

const isTrashAt = (x: number, y: number): boolean =>
  document
    .elementsFromPoint(x, y)
    .some((element) => element.closest("[data-trash]") !== null);

/** Every window's id from the back to the front, a dialog over its window. */
const drawnOrder = (
  windows: readonly OpenWindow[],
  recent: readonly string[],
): readonly string[] => {
  const back = recent.toReversed();
  return windows
    .filter(({ dialog, opener }) => dialog && opener !== undefined)
    .reduce<readonly string[]>((order, { id, opener }) => {
      const over = order.indexOf(opener ?? "");
      return order.indexOf(id) > over
        ? order
        : order
            .toSpliced(over + 1, 0, id)
            .filter((each, at) => each !== id || at === over + 1);
    }, back);
};

/** Boxes that fly out as each window opens, and back as it closes. */
const useFlights = (
  wanted: boolean,
  windows: readonly OpenWindow[],
  frames: Frames,
  screen: Screen,
) => {
  const [flights, setFlights] = useState<readonly Flight[]>([]);
  const [arriving, setArriving] = useState<ReadonlySet<string>>(new Set());
  const known = useRef<Frames | undefined>(undefined);
  const count = useRef(0);
  const center: Box = {
    height: 0,
    width: 0,
    x: screen.x + screen.width / 2,
    y: screen.y + screen.height / 2,
  };
  useEffect(() => {
    const was = known.current;
    known.current = frames;
    if (wanted && was !== undefined && !matchMedia(STILL).matches) {
      const opened = windows.filter(({ id }) => !was.has(id));
      const from = ({ opener }: OpenWindow) =>
        (opener === undefined ? undefined : frames.get(opener)?.box) ?? center;
      const started = [
        ...opened.map((window) => ({
          from: from(window),
          to: frames.get(window.id)?.box ?? center,
        })),
        ...[...was]
          .filter(([id]) => !frames.has(id))
          .map(([, { box }]) => ({ from: box, to: shrunk(box) })),
      ].map((flight) => {
        count.current += 1;
        return { ...flight, id: count.current };
      });
      if (started.length > 0) {
        setFlights((flying) => [...flying, ...started]);
        setArriving(new Set(opened.map(({ id }) => id)));
      }
    }
  });
  const onLanded = useCallback((id: number) => {
    setFlights((flying) => flying.filter((flight) => flight.id !== id));
    setArriving(new Set());
  }, []);
  return { arriving, flights, onLanded };
};

const STILL = "(prefers-reduced-motion: reduce)";

const shrunk = ({ height, width, x, y }: Box): Box => ({
  height: 0,
  width: 0,
  x: x + width / 2,
  y: y + height / 2,
});
