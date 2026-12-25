import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import { ownedChords } from "@domicile-desktop/sdk/own-keybindings";
import { ResizeEdge } from "@domicile-desktop/sdk/window-state";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { usePointerLock } from "@domicile-desktop/sdk-react/pointer-lock";
import { useShellOptions } from "@domicile-desktop/sdk-react/use-shell-options";
import {
  DeskProvider,
  useDeskState,
  useKeyboardWhile,
} from "@domicile-desktop/showcase-kit/desk";
import type { Press } from "@domicile-desktop/showcase-kit/drag";
import { dragFrom } from "@domicile-desktop/showcase-kit/drag";
import type { Screen } from "@domicile-desktop/showcase-kit/floating";
import { useLaunch } from "@domicile-desktop/showcase-kit/launch";
import { NoticeBody } from "@domicile-desktop/showcase-kit/NoticeBody";
import { useNotices } from "@domicile-desktop/showcase-kit/notices";
import type { OpenWindow } from "@domicile-desktop/showcase-kit/open-window";
import { WindowKind } from "@domicile-desktop/showcase-kit/open-window";
import { useReadouts } from "@domicile-desktop/showcase-kit/readouts";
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
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";

import type { Size } from "./cells";
import { CELL, floatingIn, pixelsOf, roomOn } from "./cells";
import type { Command } from "./command";
import { CommandKind, commandOf, HELP, NIGHTJAR_KEYS } from "./command";
import { KeyTable } from "./KeyTable";
import { LockScreen } from "./LockScreen";
import type { Direction } from "./layout";
import {
  arranged,
  Direction as Directions,
  Half,
  neighborOf,
  panesOf,
  placedIn,
  pulled,
  Split,
  swapped,
} from "./layout";
import { keptLook, PALETTE } from "./look";
import { options } from "./options";
import { Pane } from "./Pane";
import { Prompt } from "./Prompt";
import { StatusLine } from "./StatusLine";
import type { Sessions } from "./sessions";
import {
  flipped,
  movedTo,
  NO_SESSIONS,
  relaid,
  sessionOf,
  shownOn,
  splitNext,
  switchedTo,
  TOP,
  withTop,
  withWindows,
} from "./sessions";
import { TopPane } from "./TopPane";
import { useMachine } from "./useMachine";
import { WindowPane } from "./WindowPane";

/** What is up over the panes, one at a time. */
enum Panel {
  Prompt,
  Messages,
}

const CHORDS = ownedChords(NIGHTJAR_KEYS);

/** How many cells a key moves an edge. */
const RESIZE_STEP = { across: 4, down: 2 };

export const Desktop = () => {
  const screens = useScreens();
  const [sessions, setSessions] = useState<Sessions>(NO_SESSIONS);
  const names = screens.map(({ name }) => name);
  const [chosen, setHere] = useState<string | undefined>(undefined);
  const here = screens.find(({ name }) => name === chosen) ?? screens[0];
  const session = here === undefined ? 1 : shownOn(sessions, here.name, names);

  const show = (next: number) => {
    if (here !== undefined) {
      setSessions((was) => switchedTo(settled(was, names), here.name, next));
    }
  };
  const desk = useDeskState({
    next: (recent) =>
      recent.find(({ id }) => sessionOf(sessions, id) === session),
    onAsked: (id) => {
      show(sessionOf(sessions, id) ?? session);
      desk.activate(id);
    },
  });
  return (
    <DeskProvider value={desk}>
      {here === undefined ? undefined : (
        <Sessioned
          desk={desk}
          here={here}
          screens={screens}
          session={session}
          sessions={sessions}
          setHere={setHere}
          setSessions={setSessions}
          show={show}
        />
      )}
    </DeskProvider>
  );
};

/** `sessions` with every screen's session written down. */
const settled = (sessions: Sessions, screens: readonly string[]): Sessions => ({
  ...sessions,
  shown: new Map(
    screens.map((name) => [name, shownOn(sessions, name, screens)]),
  ),
});

type SessionedProps = {
  desk: ReturnType<typeof useDeskState>;
  here: Screen;
  screens: readonly Screen[];
  session: number;
  sessions: Sessions;
  setHere: (screen: string) => void;
  setSessions: (change: (was: Sessions) => Sessions) => void;
  show: (session: number) => void;
};

const Sessioned = ({
  desk,
  here,
  screens,
  session,
  sessions: held,
  setHere,
  setSessions,
  show,
}: SessionedProps) => {
  const domicile = useDomicile();
  const { activate, borrowKeyboard, close, recent, windows } = desk;
  const { clock, startPage } = useShellOptions(domicile, options);
  const [look, setLook] = useKept(keptLook);
  const launch = useLaunch();
  const notices = useNotices();
  const readouts = useReadouts();
  const { changeVolume, toggleMuted } = useVolume();
  const [panel, setPanel] = useState<Panel | undefined>(undefined);
  const [inverted, setInverted] = useState<ReadonlySet<string>>(new Set());
  const [ringing, setRinging] = useState<string | undefined>(undefined);
  const [resizing, setResizing] = useState(false);
  usePointerLock(domicile.windows);

  const names = screens.map(({ name }) => name);
  const area = roomOn(here);
  const lastIn = (of: number): string | undefined =>
    recent.find((id) => sessionOf(held, id) === of);
  // The active window, unless it is in a session that is not on this screen.
  const active = windows.find(
    ({ id }) => id === desk.active?.id && id === lastIn(session),
  );
  const sessions = withWindows(settled(held, names), windows, {
    area,
    beside: lastIn(session),
    screen: here.name,
  });
  useEffect(() => {
    // Only a window that opened or closed changes them here.
    if (sessions.trees !== held.trees || sessions.floating !== held.floating) {
      setSessions(() => sessions);
    }
  });

  const machine = useMachine(
    windows.flatMap((window) => {
      const pid =
        window.kind === WindowKind.App ? window.client.pid : window.page.pid;
      return pid === undefined ? [] : [pid];
    }),
  );

  // The user is on the screen of the window they last went to.
  const activeId = desk.active?.id;
  const followed = useRef(activeId);
  useEffect(() => {
    if (followed.current !== activeId && activeId !== undefined) {
      followed.current = activeId;
      const on = names.find(
        (name) =>
          shownOn(sessions, name, names) === sessionOf(sessions, activeId),
      );
      if (on !== undefined) {
        setHere(on);
      }
    }
  });

  const goTo = (next: number) => {
    show(next);
    const last = lastIn(next);
    if (last === undefined) {
      // Nothing there takes keys, so they stop going to the window left.
      borrowKeyboard();
    } else {
      activate(last);
    }
  };
  const placed = placedIn(sessions.trees.get(session), area);
  const focus = (direction: Direction) => {
    const windowed = new Map([...placed].filter(([id]) => id !== TOP));
    const next =
      active === undefined
        ? lastIn(session)
        : neighborOf(windowed, active.id, direction);
    if (next === undefined) {
      const screen = screenBeside(screens, here, direction);
      if (screen !== undefined) {
        setHere(screen.name);
        const last = lastIn(shownOn(sessions, screen.name, names));
        if (last !== undefined) {
          activate(last);
        }
      }
    } else {
      activate(next);
    }
  };
  const lay = (change: Parameters<typeof relaid>[2]) => {
    setSessions((was) => relaid(was, session, change));
  };

  const run = (command: Command, window: OpenWindow | undefined = active) => {
    const id = window?.id;
    setPanel(undefined);
    switch (command.kind) {
      case CommandKind.Terminal: {
        launch.terminal();
        break;
      }
      case CommandKind.Prompt: {
        setPanel(panel === Panel.Prompt ? undefined : Panel.Prompt);
        break;
      }
      case CommandKind.Messages: {
        setPanel(panel === Panel.Messages ? undefined : Panel.Messages);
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
      case CommandKind.Focus: {
        focus(command.direction);
        break;
      }
      case CommandKind.Swap: {
        const other =
          id === undefined
            ? undefined
            : neighborOf(placed, id, command.direction);
        if (id !== undefined && other !== undefined) {
          lay((tree) => swapped(tree, id, other));
        }
        break;
      }
      case CommandKind.Resize: {
        const { direction } = command;
        if (id !== undefined) {
          const across =
            direction === Directions.Left || direction === Directions.Right;
          lay((tree) =>
            pulled(
              tree,
              id,
              direction,
              across ? RESIZE_STEP.across : RESIZE_STEP.down,
              area,
            ),
          );
        }
        break;
      }
      case CommandKind.Split: {
        setSessions((was) => splitNext(was, command.split));
        break;
      }
      case CommandKind.Layout: {
        lay((tree) => arranged(panesOf(tree), command.arrangement));
        break;
      }
      case CommandKind.Zoom: {
        setSessions((was) => ({
          ...was,
          zoomed: flipped(was.zoomed, session),
        }));
        break;
      }
      case CommandKind.Fullscreen: {
        if (id !== undefined) {
          setFullscreen(id);
        }
        break;
      }
      case CommandKind.Invert: {
        if (id !== undefined) {
          setInverted((was) => flipped(was, id));
        }
        break;
      }
      case CommandKind.Session: {
        goTo(command.session);
        break;
      }
      case CommandKind.Send: {
        if (id !== undefined) {
          setSessions((was) => movedTo(was, id, command.session, area));
          const left = recent.find(
            (each) => each !== id && sessionOf(sessions, each) === session,
          );
          if (left === undefined) {
            borrowKeyboard();
          } else {
            activate(left);
          }
        }
        break;
      }
      case CommandKind.Top: {
        setSessions((was) => withTop(was, session, active?.id, area));
        break;
      }
      case CommandKind.Palette: {
        setLook({ palette: command.palette });
        break;
      }
      case CommandKind.Tint: {
        setLook({ tint: !look.tint });
        break;
      }
      case CommandKind.Scanlines: {
        setLook({ scanlines: !look.scanlines });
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
      case CommandKind.Lock: {
        domicile.session.lock();
        break;
      }
    }
  };
  const setFullscreen = (id: string, now?: boolean) => {
    setSessions((was) => ({
      ...was,
      fullscreen: flipped(was.fullscreen, id, now),
    }));
  };
  useShellCommands({
    help: HELP,
    keys: NIGHTJAR_KEYS,
    parse: commandOf,
    run,
  });
  useWindowRequests({
    // A pane is where its layout says, so an app's own title bar moves nothing.
    onDrag: () => undefined,
    onFullscreen: setFullscreen,
    onMaximize: (id, maximized) => {
      setSessions((was) => {
        const of = sessionOf(was, id);
        return of === undefined
          ? was
          : { ...was, zoomed: flipped(was.zoomed, of, maximized) };
      });
    },
    onMinimize: () => undefined,
  });
  useBells(setRinging);

  /** Moves the edges of `id`'s pane with the pointer. */
  const pull = (
    id: string,
    of: number,
    room: Box,
    edge: ResizeEdge,
    press: Press,
  ) => {
    const from = sessions.trees.get(of);
    dragFrom(press, {
      onEnd: () => {
        setResizing(false);
      },
      onMove: (dx, dy) => {
        setResizing(true);
        const across = Math.round(dx / CELL.width);
        const down = Math.round(dy / CELL.height);
        const tree = SIDES[edge].reduce(
          (each, { direction, half }) =>
            pulled(
              each,
              id,
              direction,
              direction === Directions.Right ? across : down,
              room,
              half,
            ),
          from,
        );
        setSessions((was) => relaid(was, of, () => tree));
      },
    });
  };

  const hidePanel = () => {
    setPanel(undefined);
  };
  const palette = PALETTE[look.palette];
  const flags = [
    ...(sessions.zoomed.has(session) ? ["zoomed"] : []),
    ...(sessions.split === undefined
      ? []
      : [sessions.split === Split.Beside ? "next beside" : "next below"]),
  ];
  const listed = [...new Set([...sessions.trees.keys(), session])].toSorted(
    (a, b) => a - b,
  );
  return (
    <div
      className="desk"
      data-tint={look.tint}
      style={
        {
          "--background": palette.background,
          "--bright": palette.bright,
          "--dim": palette.dim,
          "--text": palette.text,
          "--tint": palette.tint,
        } as CSSProperties
      }
    >
      {windows.flatMap((window) => {
        const { id } = window;
        const of = sessionOf(sessions, id);
        const screen = screens.find(
          ({ name }) => shownOn(sessions, name, names) === of,
        );
        const on = screen ?? here;
        const room = roomOn(on);
        const tree = of === undefined ? undefined : sessions.trees.get(of);
        const floating = sessions.floating.has(id);
        const zoomed = of !== undefined && sessions.zoomed.has(of);
        const last = of === undefined ? undefined : lastIn(of);
        const fullscreen = sessions.fullscreen.has(id);
        const cells = floating
          ? floatingIn(sizeOf(window), room)
          : placedIn(tree, room).get(id);
        return cells === undefined || of === undefined
          ? []
          : [
              <WindowPane
                active={id === active?.id}
                box={
                  fullscreen
                    ? on
                    : pixelsOf(zoomed && !floating ? room : cells, on)
                }
                floating={floating}
                fullscreen={fullscreen}
                inverted={inverted.has(id)}
                key={id}
                number={panesOf(tree).indexOf(id) + 1}
                onFullscreen={(now) => {
                  setFullscreen(id, now);
                }}
                onPress={() => {
                  activate(id);
                }}
                onPull={(edge, press) => {
                  pull(id, of, room, edge, press);
                }}
                onRang={() => {
                  setRinging(undefined);
                }}
                overFullscreen={
                  floating && isOverAny(sessions.fullscreen, window, windows)
                }
                resizing={resizing}
                ringing={ringing === id}
                screen={on.name}
                seen={
                  screen !== undefined &&
                  (!zoomed || floating || fullscreen || id === last)
                }
                window={window}
              />,
            ];
      })}
      {screens.map((screen) => {
        const of = shownOn(sessions, screen.name, names);
        const tree = sessions.trees.get(of);
        const room = roomOn(screen);
        const top = placedIn(tree, room).get(TOP);
        return (
          <div className="screen" key={screen.name}>
            {top === undefined || sessions.zoomed.has(of) ? undefined : (
              <Pane
                active={false}
                box={pixelsOf(top, screen)}
                corner={machine === undefined ? undefined : `up ${machine.up}`}
                title={`${panesOf(tree).indexOf(TOP) + 1} top`}
              >
                <TopPane machine={machine} />
              </Pane>
            )}
            {tree === undefined ? (
              <div
                className="empty"
                style={{
                  height: screen.height - CELL.height,
                  left: screen.x,
                  top: screen.y,
                  width: screen.width,
                }}
              >
                <KeyTable />
              </div>
            ) : undefined}
            <StatusLine
              box={{
                ...screen,
                height: CELL.height,
                y: screen.y + screen.height - CELL.height,
              }}
              flags={screen.name === here.name ? flags : []}
              machine={machine}
              messages={notices.all.length}
              onMessages={() => {
                setPanel(Panel.Messages);
              }}
              onSession={(next) => {
                setHere(screen.name);
                goTo(next);
              }}
              readouts={readouts}
              sessions={listed.map((each) => ({
                name: nameOf(windows, lastIn(each)),
                session: each,
                urgent: windows.some(
                  ({ id, urgent }) =>
                    urgent && sessionOf(sessions, id) === each,
                ),
              }))}
              shown={of}
              twentyFourHours={clock.twentyFourHours}
            />
          </div>
        );
      })}
      <div
        className="messages"
        style={{
          bottom: `calc(100% - ${here.y + here.height - 2 * CELL.height}px)`,
          left: here.x,
          width: here.width,
        }}
      >
        {notices.popped.map((notice) => (
          <div className="popped" key={notice.id}>
            <div className="title">
              {notice.appName === "" ? "message" : notice.appName.toLowerCase()}
            </div>
            <div className="message">
              <NoticeBody
                done={{
                  label: "ok",
                  run: () => {
                    notices.putAway(notice.id);
                  },
                }}
                notice={notice}
              />
            </div>
          </div>
        ))}
      </div>
      {panel === undefined ? undefined : (
        <div aria-hidden="true" className="under" onPointerDown={hidePanel} />
      )}
      {panel === Panel.Prompt ? (
        <Prompt
          box={pixelsOf(promptBox(area), here)}
          onCommand={run}
          onDone={hidePanel}
          onSplit={(split) => {
            setSessions((was) => splitNext(was, split));
          }}
        />
      ) : undefined}
      {panel === Panel.Messages ? (
        <Messages box={pixelsOf(promptBox(area), here)} onDone={hidePanel} />
      ) : undefined}
      <ShellDialogs chords={CHORDS} screen={here.name} />
      <LockScreen screens={screens} />
      {look.scanlines ? <div className="scanlines" /> : undefined}
    </div>
  );
};

type MessagesProps = { box: Box; onDone: () => void };

const Messages = ({ box, onDone }: MessagesProps) => {
  useKeyboardWhile(true);
  const { notifications } = useDomicile();
  const list = notifications.list ?? [];
  const frame = useRef<HTMLDivElement>(null);
  useEscape(onDone);
  useEffect(() => {
    frame.current?.focus();
  }, []);
  return (
    <Pane
      active
      box={box}
      corner={`${list.length}`}
      foot={
        list.length === 0 ? undefined : (
          <button
            onClick={() => {
              notifications.dismiss(list.map(({ id }) => id));
            }}
            type="button"
          >
            clear all
          </button>
        )
      }
      title="messages"
      z={2000}
    >
      <div className="log" ref={frame} tabIndex={-1}>
        {list.length === 0 ? <p className="dim">nothing yet</p> : undefined}
        {list.toReversed().map((notice) => (
          <div className="message" key={notice.id}>
            <NoticeBody
              done={{
                label: "clear",
                run: () => {
                  notifications.dismiss([notice.id]);
                },
              }}
              notice={notice}
            />
          </div>
        ))}
      </div>
    </Pane>
  );
};

/** The edges a drag of each side or corner moves, as if pushed right or down. */
const SIDES: Readonly<
  Record<ResizeEdge, readonly { direction: Direction; half: Half }[]>
> = {
  [ResizeEdge.Top]: [{ direction: Directions.Down, half: Half.Second }],
  [ResizeEdge.Bottom]: [{ direction: Directions.Down, half: Half.First }],
  [ResizeEdge.Left]: [{ direction: Directions.Right, half: Half.Second }],
  [ResizeEdge.Right]: [{ direction: Directions.Right, half: Half.First }],
  [ResizeEdge.TopLeft]: [
    { direction: Directions.Down, half: Half.Second },
    { direction: Directions.Right, half: Half.Second },
  ],
  [ResizeEdge.TopRight]: [
    { direction: Directions.Down, half: Half.Second },
    { direction: Directions.Right, half: Half.First },
  ],
  [ResizeEdge.BottomLeft]: [
    { direction: Directions.Down, half: Half.First },
    { direction: Directions.Right, half: Half.Second },
  ],
  [ResizeEdge.BottomRight]: [
    { direction: Directions.Down, half: Half.First },
    { direction: Directions.Right, half: Half.First },
  ],
};

/** The prompt's box, low and to the right of the middle. */
const promptBox = (room: Box): Box => {
  const width = Math.min(86, room.width);
  const height = Math.min(14, room.height);
  return {
    height,
    width,
    x: Math.floor((room.width - width) / 2),
    y: Math.floor((room.height - height) / 2),
  };
};

/** Whether `window` came from one of `ids`, or from a window that did. */
const isOverAny = (
  ids: ReadonlySet<string>,
  { opener }: OpenWindow,
  windows: readonly OpenWindow[],
): boolean => {
  const from = windows.find(({ id }) => id === opener);
  return (
    from !== undefined && (ids.has(from.id) || isOverAny(ids, from, windows))
  );
};

const sizeOf = (window: OpenWindow): Size =>
  window.kind === WindowKind.App ? window.client : {};

/** What the status line calls a session: the window last used in it. */
const nameOf = (
  windows: readonly OpenWindow[],
  last: string | undefined,
): string =>
  windows.find(({ id }) => id === last)?.app.name.toLowerCase() ?? "";

/** The nearest screen that way. */
const screenBeside = (
  screens: readonly Screen[],
  from: Screen,
  direction: Direction,
): Screen | undefined => {
  const along = ({ height, width, x, y }: Screen): number => {
    switch (direction) {
      case Directions.Left: {
        return -(x + width / 2);
      }
      case Directions.Right: {
        return x + width / 2;
      }
      case Directions.Up: {
        return -(y + height / 2);
      }
      case Directions.Down: {
        return y + height / 2;
      }
    }
  };
  const [next] = screens
    .filter((screen) => along(screen) > along(from))
    .toSorted((a, b) => along(a) - along(b));
  return next;
};
