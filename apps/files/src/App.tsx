import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { steppedTo } from "@domicile-desktop/sdk-component-library/list-walk";
import {
  createToastManager,
  TextToaster,
  Toaster,
} from "@domicile-desktop/sdk-component-library/Toaster";
import { useUserFolders } from "@domicile-desktop/sdk-component-library/useUserFolders";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { grid, vstack } from "../styled-system/patterns";
import type { Desk } from "./desk";
import type { Entry } from "./entry";
import { EntryKind, sorted, visible } from "./entry";
import { Files } from "./Files";
import type { Held } from "./file-act";
import type { FilesService } from "./files-service";
import { Header } from "./Header";
import type { Previews } from "./InsideView";
import { Pane } from "./Pane";
import {
  crumbsOf,
  folderOf,
  Place,
  parentOf,
  stepped,
  steps,
  trailFrom,
  visited,
} from "./place";
import { placeItems } from "./place-items";
import { QuickPreview } from "./QuickPreview";
import { Sidebar } from "./Sidebar";
import type { Selection } from "./selection";
import {
  extendedTo,
  NONE_PICKED,
  pickedAll,
  pickedOnly,
  toggled,
  within,
} from "./selection";
import type { Look, Store } from "./store";
import { useFileKeys } from "./useFileKeys";
import { ContentsKind, usePlace } from "./usePlace";

/** How long a toast stays. */
const TOAST_MS = 6000;

const NO_ENTRIES: readonly Entry[] = [];

type Props = {
  /** The time now, in milliseconds since 1970. */
  clock?: () => number;
  desk: Desk;
  folders: Folders;
  /** The user's home, where the window starts. */
  home: string;
  previews: Previews;
  service: FilesService;
  store: Store;
};

/**
 * The Files app: the places to go beside what the one shown holds. In a narrow
 * window the places are in a menu.
 */
export const App = ({
  clock = Date.now,
  desk,
  folders,
  home,
  previews,
  service,
  store,
}: Props) => {
  const [toasts] = useState(createToastManager);
  const [trail, setTrail] = useState(() => trailFrom(Place.Folder(home)));
  const [look, setLook] = useState(() => store.read());
  const [picked, setPicked] = useState<Selection>(NONE_PICKED);
  const [large, setLarge] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const found = useUserFolders(folders, home);
  const items = useMemo(() => placeItems(home, found), [found, home]);
  const userFolders = useMemo(() => found.map(({ path }) => path), [found]);
  const contents = usePlace({
    clock,
    folders,
    home,
    place: trail.at,
    service,
    userFolders,
  });
  const held =
    contents.kind === ContentsKind.Listed ? contents.held.entries : NO_ENTRIES;
  const entries = useMemo(
    () => sorted(visible(held, look.hidden), look.sort),
    [held, look],
  );
  const order = useMemo(() => entries.map(({ path }) => path), [entries]);
  const selection = useMemo(() => within(picked, order), [order, picked]);

  const chosen = entries.filter(({ path }) => selection.paths.has(path));
  const single = chosen.length === 1 ? chosen[0] : undefined;

  const shownFolder = folderOf(trail.at);

  const show = (next: Look) => {
    setLook(next);
    store.write(next);
  };

  const go = useCallback((place: Place, pick: Selection = NONE_PICKED) => {
    setTrail((current) => visited(current, place));
    setPicked(pick);
    scroller.current?.scrollTo({ top: 0 });
  }, []);
  const step = (by: -1 | 1) => {
    setTrail(stepped(trail, by));
    setPicked(NONE_PICKED);
  };
  const up = () => {
    const folder = folderOf(trail.at);
    const parent = folder === undefined ? undefined : parentOf(folder);
    if (folder !== undefined && parent !== undefined) {
      go(Place.Folder(parent), pickedOnly(folder));
    }
  };

  const open = useCallback(
    ({ kind, name, path, was }: Entry, app?: string) => {
      // What is in the trash is put back first.
      if (was === undefined) {
        if (kind === EntryKind.Folder) {
          go(Place.Folder(path));
        } else {
          desk.open(path, app).catch((error: unknown) => {
            // biome-ignore lint/suspicious/noConsole: the toast leaves out why
            console.error(`cannot open ${path}`, error);
            toasts.add({
              description: "No app opened it.",
              timeout: TOAST_MS,
              title: `Couldn't open ${name}`,
              type: "danger",
            });
          });
        }
      }
    },
    [desk, go, toasts],
  );

  const pick = useCallback(
    (path: string, { ctrlKey, metaKey, shiftKey }: Held) => {
      setPicked((current) => {
        if (shiftKey) {
          return extendedTo(current, order, path);
        } else {
          return ctrlKey || metaKey ? toggled(current, path) : pickedOnly(path);
        }
      });
    },
    [order],
  );
  const act = useMemo(() => ({ onOpen: open, onPick: pick }), [open, pick]);

  const walk = (by: number, extend: boolean) => {
    const from =
      selection.at === undefined ? undefined : order.indexOf(selection.at);
    const path =
      order[from === undefined ? 0 : steppedTo(from, by, order.length)];
    if (path !== undefined) {
      setPicked(extend ? extendedTo(selection, order, path) : pickedOnly(path));
    }
  };

  useFileKeys({
    onAll: () => {
      setPicked(pickedAll(order));
    },
    onHidden: () => {
      show({ ...look, hidden: !look.hidden });
    },
    onNone: () => {
      setPicked(NONE_PICKED);
    },
    onOpen: () => {
      for (const entry of chosen) {
        open(entry);
      }
    },
    onPreview: () => {
      setLarge(single !== undefined);
    },
    onStep: walk,
    onTrail: step,
    onUp: up,
  });

  // The focus goes with the pick, from another file or from nowhere.
  useEffect(() => {
    const { activeElement } = document;
    if (
      selection.at !== undefined &&
      (activeElement === document.body ||
        activeElement?.getAttribute("role") === "option")
    ) {
      scroller.current
        ?.querySelector<HTMLElement>(
          `[data-path="${CSS.escape(selection.at)}"]`,
        )
        ?.focus();
    }
  }, [selection.at]);

  return (
    <Toaster.Provider toastManager={toasts}>
      <div className={windowStyles}>
        <div
          className={layoutStyles}
          data-preview={look.preview ? "" : undefined}
        >
          <div className={sidebarStyles}>
            <Sidebar at={trail.at} items={items} onPlace={go} />
          </div>
          <main className={mainStyles}>
            <Header
              at={trail.at}
              home={home}
              items={items}
              look={look}
              onLook={show}
              onPlace={go}
              onStep={step}
              steps={steps(trail)}
            />
            {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a press beside the files picks none, as Escape does */}
            <div
              className={scrollerStyles}
              onClick={() => {
                setPicked(NONE_PICKED);
              }}
              ref={scroller}
            >
              <Files
                act={act}
                contents={contents}
                entries={entries}
                focusable={selection.at ?? order[0]}
                look={look}
                now={clock()}
                onHome={() => {
                  go(Place.Folder(home));
                }}
                onSort={(sort) => {
                  show({ ...look, sort });
                }}
                paths={selection.paths}
                place={trail.at}
                thumbnails={previews.thumbnails}
              />
            </div>
          </main>
          {look.preview && (
            <div className={paneStyles}>
              <Pane
                around={
                  shownFolder === undefined
                    ? undefined
                    : {
                        count: entries.length,
                        name: crumbsOf(shownFolder, home).at(-1)?.name ?? "",
                      }
                }
                home={home}
                now={clock()}
                onOpen={open}
                picked={chosen}
                previews={previews}
                service={service}
              />
            </div>
          )}
        </div>
        <QuickPreview
          entry={large ? single : undefined}
          onClose={() => {
            setLarge(false);
          }}
          onOpen={open}
          onStep={(by) => {
            walk(by, false);
          }}
          previews={previews}
          service={service}
        />
        <TextToaster label="Messages" />
      </div>
    </Toaster.Provider>
  );
};

/** A window too narrow for the places beside the files. */
const NARROW = "@container (max-width: 42rem)";

/** A window too narrow for the preview too. */
const SNUG = "@container (max-width: 60rem)";

const windowStyles = css({
  backgroundColor: "page",
  blockSize: "100%",
  color: "foreground",
  containerType: "inline-size",
  userSelect: "none",
});

const layoutStyles = grid({
  "&[data-preview]": {
    gridTemplateColumns: "{spacing.56} minmax(0, 1fr) {spacing.76}",
  },
  [NARROW]: {
    "&, &[data-preview]": { gridTemplateColumns: "minmax(0, 1fr)" },
  },
  [SNUG]: {
    "&[data-preview]": { gridTemplateColumns: "{spacing.56} minmax(0, 1fr)" },
  },
  blockSize: "100%",
  gap: 0,
  gridTemplateColumns: "{spacing.56} minmax(0, 1fr)",
  gridTemplateRows: "minmax(0, 1fr)",
});

const sidebarStyles = css({
  [NARROW]: { display: "none" },
  borderInlineEnd: "1px solid {colors.divider}",
  minBlockSize: 0,
});

const mainStyles = vstack({
  alignItems: "stretch",
  gap: 0,
  minBlockSize: 0,
  minInlineSize: 0,
});

const paneStyles = css({ [SNUG]: { display: "none" }, minBlockSize: 0 });

const scrollerStyles = css({
  flexGrow: 1,
  minBlockSize: 0,
  overflowY: "auto",
  padding: 4,
  position: "relative",
});
