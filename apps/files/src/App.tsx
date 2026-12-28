import type { Point } from "@domicile-desktop/sdk-component-library/ContextMenu";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { steppedTo } from "@domicile-desktop/sdk-component-library/list-walk";
import {
  createToastManager,
  TextToaster,
  Toaster,
} from "@domicile-desktop/sdk-component-library/Toaster";
import { UserFolder } from "@domicile-desktop/sdk-component-library/user-folders";
import { useUserFolders } from "@domicile-desktop/sdk-component-library/useUserFolders";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { grid, vstack } from "../styled-system/patterns";
import type { Clip } from "./clip";
import { clipText } from "./clip";
import type { Desk } from "./desk";
import type { Carried } from "./drag";
import { carry as carryIn } from "./drag";
import type { Drive, Drives } from "./drives";
import { isBusy } from "./drives";
import { DROPPING, Dropped, DroppedKind, takingIn } from "./drop-props";
import { Caret } from "./EntryName";
import type { Entry } from "./entry";
import { EntryKind, Sort, sorted, visible, zipNameOf } from "./entry";
import { FileMenu } from "./FileMenu";
import type { Naming } from "./Files";
import { Files, viewOf } from "./Files";
import { Filters } from "./Filters";
import { hasWords } from "./Found";
import type { Held } from "./file-act";
import type { FilesService } from "./files-service";
import { Header } from "./Header";
import type { Previews } from "./InsideView";
import { KeysDialog } from "./KeysDialog";
import type { Marks } from "./marks";
import { columnsShown, fileAt } from "./on-screen";
import { Pane } from "./Pane";
import type { Pins } from "./pins";
import type { Crumb } from "./place";
import {
  folderNameOf,
  folderOf,
  isWithin,
  Place,
  PlaceKind,
  parentOf,
  rootOf,
  stepped,
  steps,
  trailFrom,
  visited,
} from "./place";
import type { PlaceItem } from "./place-items";
import { placeItems } from "./place-items";
import { QuestionDialog } from "./QuestionDialog";
import { QuickPreview } from "./QuickPreview";
import { SearchBox } from "./SearchBox";
import { Sidebar } from "./Sidebar";
import type { Sought } from "./search";
import { isSearch, NOTHING_SOUGHT, sortedFinds, wordsOf } from "./search";
import type { Selection } from "./selection";
import {
  cursorAt,
  extendedTo,
  NONE_PICKED,
  pickedAll,
  pickedOnly,
  toggled,
  within,
} from "./selection";
import type { Start } from "./start";
import type { Look, Store } from "./store";
import { View } from "./store";
import { UnlockDialog } from "./UnlockDialog";
import { useArrange } from "./useArrange";
import { useClipboard } from "./useClipboard";
import { useDrives } from "./useDrives";
import { useFileKeys } from "./useFileKeys";
import { usePins } from "./usePins";
import { ContentsKind, usePlace } from "./usePlace";
import type { Finds } from "./useSearch";
import { useSearch } from "./useSearch";
import { LineKind, Mode, useVim } from "./useVim";
import { VimBar } from "./VimBar";

/** How long a toast stays. */
const TOAST_MS = 6000;

/** What keeps the focus when the pick moves. */
const HOLDS_FOCUS = "input, textarea, [role=menu], [role=dialog]";

const NO_ENTRIES: readonly Entry[] = [];

/** A right click's menu, of a file or the folder shown. */
type MenuShown = {
  at: Point;
  entry: Entry | undefined;
  open: boolean;
  /** What it does once it is gone, so the focus it returns stays put. */
  after: (() => void) | undefined;
};

type Props = {
  clip: Clip;
  /** The time now, in milliseconds since 1970. */
  clock?: () => number;
  desk: Desk;
  /** Hears of drives and mounts them. */
  drives: Drives;
  folders: Folders;
  /** The user's home. */
  home: string;
  marks: Marks;
  pins: Pins;
  previews: Previews;
  service: FilesService;
  /** Where the window opens: the home, unless something else is asked for. */
  start?: Start | undefined;
  store: Store;
};

/**
 * The Files app: the places to go beside what the one shown holds. In a narrow
 * window the places are in a menu.
 */
export const App = ({
  clip,
  clock = Date.now,
  desk,
  drives: source,
  folders,
  home,
  marks,
  pins,
  previews,
  service,
  start = { folder: home, pick: undefined },
  store,
}: Props) => {
  const [toasts] = useState(createToastManager);
  const [trail, setTrail] = useState(() =>
    trailFrom(Place.Folder(start.folder)),
  );
  const [saved, setSaved] = useState(() => store.read());
  /** Recent goes by when, whatever folders are sorted by. */
  const [recentSort, setRecentSort] = useState(Sort.Newest);
  const [picked, setPicked] = useState<Selection>(() =>
    start.pick === undefined ? NONE_PICKED : pickedOnly(start.pick),
  );
  const [large, setLarge] = useState(false);
  const [naming, setNaming] = useState<Naming | undefined>(undefined);
  /** What moving with the keys does to what is picked. */
  const [mode, setMode] = useState(Mode.Normal);
  const [menu, setMenu] = useState<MenuShown | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null);

  const found = useUserFolders(folders, home);
  const { act: pinAct, pinned } = usePins(pins);
  const { drives, measure, room } = useDrives(source, service);
  /** The drive whose password is asked for. */
  const [unlocking, setUnlocking] = useState<Drive | undefined>(undefined);
  const items = useMemo(
    () => placeItems(home, found, drives, pinned),
    [drives, found, home, pinned],
  );
  const roots = useMemo(() => rootsOf(home, drives), [drives, home]);
  const userFolders = useMemo(() => found.map(({ path }) => path), [found]);
  const [sought, setSought] = useState(NOTHING_SOUGHT);
  const searching = isSearch(sought);
  const inRecent = !searching && trail.at.kind === PlaceKind.Recent;
  const look = useMemo(
    () => (inRecent ? { ...saved, sort: recentSort } : saved),
    [inRecent, recentSort, saved],
  );
  const search = useMemo(
    () => (searching ? { roots, words: wordsOf(sought.text) } : undefined),
    [roots, searching, sought.text],
  );
  const finds = useSearch({
    clock,
    folder: searchedFrom(trail.at, home, roots),
    service,
    sought,
  });
  const listed = usePlace({
    clock,
    folders,
    home,
    place: trail.at,
    service,
    userFolders,
  });
  const contents = finds?.contents ?? listed;
  const held =
    contents.kind === ContentsKind.Listed ? contents.held.entries : NO_ENTRIES;
  const entries = useMemo(
    () =>
      finds === undefined
        ? sorted(visible(held, look.hidden), look.sort)
        : sortedFinds(held, look.sort),
    [finds, held, look],
  );
  const order = useMemo(() => entries.map(({ path }) => path), [entries]);
  const selection = useMemo(() => within(picked, order), [order, picked]);

  const chosen = entries.filter(({ path }) => selection.paths.has(path));
  const chosenPaths: readonly string[] = chosen.map(({ path }) => path);
  const shownFolder = searching ? undefined : folderOf(trail.at);
  const inTrash = !searching && trail.at.kind === PlaceKind.Trash;
  const single = chosen.length === 1 ? chosen[0] : undefined;
  if (large && single === undefined) {
    // It went, or was a folder gone to: the next one picked shows as usual.
    setLarge(false);
  }

  const show = (next: Look) => {
    const kept = inRecent ? { ...next, sort: saved.sort } : next;
    if (inRecent) {
      setRecentSort(next.sort);
    }
    setSaved(kept);
    store.write(kept);
  };

  const lastPicked = useRef(picked);
  useEffect(() => {
    lastPicked.current = picked;
  }, [picked]);
  const onArranging = useCallback(() => {
    const before = lastPicked.current;
    return (paths: readonly string[]) => {
      setPicked((current) => {
        if (current === before) {
          return paths.length === 0 ? cursorAt(current.at) : pickedAll(paths);
        } else {
          // The user picked others meanwhile, and what they do next is for
          // those.
          return current;
        }
      });
      // A search does not hear of changes, so it looks again.
      setSought((current) => ({ ...current }));
      measure();
    };
  }, [measure]);
  const { arrange, question } = useArrange({
    clock,
    folders,
    onArranging,
    roots,
    service,
    toasts,
  });

  /** Puts files in a place. */
  const drop = useCallback(
    (place: Place, dropped: Dropped) => {
      switch (place.kind) {
        case PlaceKind.Folder: {
          switch (dropped.kind) {
            case DroppedKind.Contents: {
              arrange.save(dropped.files, place.path);
              break;
            }
            case DroppedKind.Paths: {
              const { cut, paths } = dropped;
              arrange.transfer(
                (cut ?? staysOnDrive(paths, place.path, roots))
                  ? "move"
                  : "copy",
                paths,
                place.path,
              );
              break;
            }
          }
          break;
        }
        case PlaceKind.Trash: {
          if (dropped.kind === DroppedKind.Contents) {
            throw new Error("the trash takes only files on a drive");
          } else {
            arrange.trash(dropped.paths);
          }
          break;
        }
        case PlaceKind.Recent: {
          throw new Error("Recent takes no files");
        }
      }
    },
    [arrange, roots],
  );
  const paste = (carried: Carried, folder = shownFolder) => {
    if (folder !== undefined) {
      drop(Place.Folder(folder), Dropped.Paths(carried.cut, carried.paths));
      // What was cut is not there to paste again.
      if (carried.cut) {
        clip.write(undefined);
      }
    }
  };
  const carry = (cut: boolean, paths = chosenPaths) => {
    const carried = { cut, paths: [...paths] };
    clip.write(carried);
    copyText(clipText(carried));
  };
  const copyText = (text: string) => {
    desk.copyText(text).catch((error: unknown) => {
      // biome-ignore lint/suspicious/noConsole: the toast leaves out why
      console.error("cannot copy", error);
      toasts.add({
        timeout: TOAST_MS,
        title: "Couldn't copy that",
        type: "danger",
      });
    });
  };
  /** Makes one called `name`, or one to be named now. */
  const newFolder = (name?: string) => {
    if (shownFolder !== undefined) {
      arrange.newFolder(shownFolder, name).then(
        (path) => {
          if (path !== undefined && name === undefined) {
            setNaming({ caret: Caret.Stem, path });
          }
        },
        (error: unknown) => {
          // biome-ignore lint/suspicious/noConsole: a bug, which nothing else tells
          console.error("making a folder broke", error);
        },
      );
    }
  };
  /** Trashes files: what is in the trash, or `forever`, is deleted. */
  const remove = (forever: boolean, paths = chosenPaths) => {
    if (paths.length > 0) {
      if (forever || inTrash) {
        arrange.deleteForever(paths);
      } else {
        // The keys go on from the next one.
        setPicked(cursorAt(besideAll(order, paths)));
        arrange.trash(paths);
      }
    }
  };
  const putBack = () => {
    arrange.putBack(chosen.map(({ path }) => path));
  };

  /** Counts where the user went, which a drive that mounts late leaves be. */
  const gone = useRef(0);
  const go = useCallback((place: Place, pick: Selection = NONE_PICKED) => {
    gone.current += 1;
    setTrail((current) => visited(current, place));
    setMode(Mode.Normal);
    setPicked(pick);
    setSought(NOTHING_SOUGHT);
    scroller.current?.scrollTo({ top: 0 });
  }, []);
  const seek = (next: Sought) => {
    gone.current += 1;
    setSought(next);
    setPicked(NONE_PICKED);
    scroller.current?.scrollTo({ top: 0 });
  };
  /** Tells that `what` failed, and why when the user can do something. */
  const tellFailed = (what: string, error: unknown) => {
    // biome-ignore lint/suspicious/noConsole: the toast leaves out the cause
    console.error(what, error);
    toasts.add({
      ...(isBusy(error)
        ? { description: "Something on it is still open." }
        : {}),
      timeout: TOAST_MS,
      title: what,
      type: "danger",
    });
  };
  const goToItem = ({ drive, place }: PlaceItem) => {
    if (place !== undefined) {
      go(place);
    } else if (drive?.locked === true) {
      setUnlocking(drive);
    } else if (drive !== undefined) {
      gone.current += 1;
      const asked = gone.current;
      source.mount(drive).then(
        (path) => {
          if (gone.current === asked) {
            go(Place.Folder(path));
          }
        },
        (error: unknown) => {
          tellFailed(`Couldn't open ${drive.name}`, error);
        },
      );
    }
  };
  const eject = (drive: Drive) => {
    const at = folderOf(trail.at);
    if (
      drive.path !== undefined &&
      at !== undefined &&
      isWithin(at, drive.path)
    ) {
      go(Place.Folder(home));
    }
    source.eject(drive).then(
      () => {
        toasts.add({
          timeout: TOAST_MS,
          title: `${drive.name} is safe to unplug`,
        });
      },
      (error: unknown) => {
        tellFailed(`Couldn't eject ${drive.name}`, error);
      },
    );
  };
  const step = (by: -1 | 1, times = 1) => {
    gone.current += 1;
    setTrail((current) =>
      repeated(current, times, (each) => stepped(each, by)),
    );
    setMode(Mode.Normal);
    setPicked(NONE_PICKED);
    setSought(NOTHING_SOUGHT);
  };
  const up = (times = 1) => {
    const from = folderOf(trail.at);
    if (from !== undefined) {
      const { came, folder } = repeated(
        { came: undefined, folder: from },
        times,
        (at: { came: string | undefined; folder: string }) => {
          const parent = parentOf(at.folder);
          // A drive is the top of its files.
          return parent === undefined || driveAt(at.folder, roots) === at.folder
            ? at
            : { came: at.folder, folder: parent };
        },
      );
      if (came !== undefined) {
        go(Place.Folder(folder), pickedOnly(came));
      }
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
              description:
                kind === EntryKind.BrokenLink
                  ? "What it links to is gone."
                  : "No app opened it.",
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

  const openTerminal = (folder: string | undefined) => {
    if (folder !== undefined) {
      desk.openTerminal(folder).catch((error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: the toast leaves out the cause
        console.error("cannot open a terminal", error);
        toasts.add({
          description: "Check that your config names one.",
          timeout: TOAST_MS,
          title: "Couldn't open a terminal",
          type: "danger",
        });
      });
    }
  };

  const pick = useCallback(
    (path: string, { ctrlKey, metaKey, shiftKey }: Held) => {
      setMode(Mode.Normal);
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
  // Every file is drawn again with a new `act`, so it stays when these change.
  const latest = useRef({ order, paths: selection.paths });
  useEffect(() => {
    latest.current = { order, paths: selection.paths };
  }, [order, selection.paths]);
  const drag = useCallback(({ path }: Entry, data: DataTransfer) => {
    const { order: all, paths: chosen } = latest.current;
    const paths = chosen.has(path)
      ? all.filter((each) => chosen.has(each))
      : [path];
    setPicked((current) =>
      current.paths.has(path) ? current : pickedOnly(path),
    );
    carryIn(data, { cut: true, paths });
  }, []);
  const act = useMemo(
    () => ({
      onDrag: drag,
      onDrop: (path: string, dropped: Dropped) => {
        drop(Place.Folder(path), dropped);
      },
      onMenu: (entry: Entry, at: Point) => {
        setPicked((current) =>
          current.paths.has(entry.path) ? current : pickedOnly(entry.path),
        );
        setMenu({ after: undefined, at, entry, open: true });
      },
      onName: ({ path }: Entry, name: string | undefined) => {
        setNaming(undefined);
        if (name !== undefined) {
          arrange.rename(path, name);
        }
      },
      onOpen: open,
      onPick: pick,
    }),
    [arrange, drag, drop, open, pick],
  );
  /** Closes the menu, then runs `after` with the focus back in the files. */
  const afterMenu = (after: () => void) => () => {
    setMenu((shown) => shown && { ...shown, after, open: false });
  };
  const rename = () => {
    if (single !== undefined) {
      nameAnew(single.path, Caret.Stem);
    }
  };
  const nameAnew = (path: string, caret: Caret) => {
    // What is in the trash keeps its name.
    if (!inTrash) {
      setNaming({ caret, path });
    }
  };
  const compress = (files: readonly Entry[], name = zipNameOf(files)) => {
    arrange.compress(
      files.map(({ path }) => path),
      name.toLowerCase().endsWith(".zip") ? name : `${name}.zip`,
    );
  };

  const walk = (by: number, extend: boolean) => {
    const from =
      selection.at === undefined ? undefined : order.indexOf(selection.at);
    // From nowhere, a step is to the first file, and End still to the last.
    const nowhere = from === undefined && by !== Number.POSITIVE_INFINITY;
    const path = order[nowhere ? 0 : steppedTo(from ?? 0, by, order.length)];
    if (path !== undefined) {
      setPicked(extend ? extendedTo(selection, order, path) : pickedOnly(path));
    }
  };

  const vim = useVim({
    act: {
      carry,
      copyText,
      go,
      look: show,
      makeFolder: newFolder,
      open,
      paste: (folder) => {
        const carried = clip.read();
        if (carried !== undefined) {
          paste(carried, folder);
        }
        return carried !== undefined;
      },
      pick: setPicked,
      quit: desk.close,
      redo: arrange.redo,
      rename: nameAnew,
      renameAll: arrange.renameAll,
      search: (text) => {
        if (text === undefined) {
          document.querySelector<HTMLElement>('input[type="search"]')?.focus();
        } else {
          seek({ ...NOTHING_SOUGHT, text });
        }
      },
      step,
      terminal: () => {
        openTerminal(shownFolder);
      },
      transfer: arrange.transfer,
      trash: (paths, forever) => {
        remove(forever, paths);
      },
      undo: arrange.undo,
      unzip: arrange.extract,
      up,
      zip: compress,
    },
    downloads: found.find(({ folder }) => folder === UserFolder.Downloads)
      ?.path,
    entries,
    folder: shownFolder,
    home,
    inTrash,
    list: viewOf(look, search) === View.List,
    look,
    marks,
    mode,
    onMode: setMode,
    scroller,
    searching,
    selection,
    service,
  });
  useFileKeys({
    columns: () => columnsShown(scroller.current),
    onAll: () => {
      setPicked(pickedAll(order));
    },
    onDelete: remove,
    onHidden: () => {
      show({ ...look, hidden: !look.hidden });
    },
    onNewFolder: newFolder,
    onNone: () => {
      setPicked(cursorAt(selection.at));
    },
    onOpen: () => {
      for (const entry of chosen) {
        open(entry);
      }
    },
    onPreview: () => {
      setLarge(single !== undefined);
    },
    onRedo: arrange.redo,
    onRename: rename,
    onStep: walk,
    onTrail: step,
    onUndo: arrange.undo,
    onUp: up,
    onVim: vim.press,
  });
  useClipboard({
    clip,
    onPaste: paste,
    paths: inTrash ? [] : chosenPaths,
  });

  const typing = vim.line !== undefined;
  const finding = vim.line === LineKind.Find;
  // The focus goes with the pick, or Enter would press the button it is on.
  useEffect(() => {
    if (naming !== undefined || selection.at === undefined) {
      return;
    }
    const file = fileAt(scroller.current, selection.at);
    if (finding) {
      // The line keeps the focus, which would have scrolled to the file.
      file?.scrollIntoView({ block: "nearest" });
    } else if (
      !typing &&
      document.activeElement?.closest(HOLDS_FOCUS) === null
    ) {
      file?.focus();
    }
  }, [finding, naming, selection.at, typing]);

  return (
    <Toaster.Provider toastManager={toasts}>
      <div className={windowStyles}>
        <div
          className={layoutStyles}
          data-preview={look.preview ? "" : undefined}
        >
          <div className={sidebarStyles}>
            <Sidebar
              at={searching ? undefined : trail.at}
              items={items}
              onDrop={drop}
              onEject={eject}
              onItem={goToItem}
              pinAct={pinAct}
              room={room}
            >
              <SearchBox
                onDone={() => {
                  seek(NOTHING_SOUGHT);
                }}
                onFinds={() => {
                  walk(0, false);
                }}
                onText={(text) => {
                  seek({ ...sought, text });
                }}
                text={sought.text}
              />
            </Sidebar>
          </div>
          <main className={mainStyles}>
            <Header
              at={trail.at}
              items={items}
              look={look}
              onDrop={drop}
              onEmpty={
                inTrash && held.length > 0
                  ? () => {
                      arrange.deleteForever(held.map(({ path }) => path));
                    }
                  : undefined
              }
              onItem={goToItem}
              onLook={show}
              onNewFolder={
                shownFolder === undefined
                  ? undefined
                  : () => {
                      newFolder();
                    }
              }
              onPlace={go}
              onStep={step}
              roots={roots}
              steps={steps(trail)}
              title={
                finds === undefined
                  ? undefined
                  : foundTitle(entries.length, finds)
              }
              viewed={!hasWords(search)}
            />
            {searching && (
              <Filters
                filter={sought.filter}
                onFilter={(filter) => {
                  seek({ ...sought, filter });
                }}
              />
            )}
            {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a press beside the files picks none, as Escape does */}
            <div
              className={scrollerStyles}
              data-picking={mode === Mode.Normal ? undefined : ""}
              onClick={() => {
                setPicked(NONE_PICKED);
                setMode(Mode.Normal);
              }}
              onContextMenu={(event) => {
                if (shownFolder !== undefined) {
                  event.preventDefault();
                  setPicked(NONE_PICKED);
                  setMenu({
                    after: undefined,
                    at: { x: event.clientX, y: event.clientY },
                    entry: undefined,
                    open: true,
                  });
                }
              }}
              ref={scroller}
              {...(searching ? {} : takingIn(trail.at, drop))}
            >
              <Files
                act={act}
                contents={contents}
                entries={entries}
                focusable={selection.at ?? order[0]}
                look={look}
                naming={naming}
                now={clock()}
                onHome={() => {
                  go(Place.Folder(home));
                }}
                onSearchEnd={() => {
                  seek(NOTHING_SOUGHT);
                }}
                onSort={(sort) => {
                  show({ ...look, sort });
                }}
                paths={selection.paths}
                place={trail.at}
                scroller={scroller}
                search={search}
                thumbnails={previews.thumbnails}
              />
            </div>
            <VimBar vim={vim} />
          </main>
          {look.preview && (
            <div className={paneStyles}>
              <Pane
                around={
                  shownFolder === undefined
                    ? undefined
                    : {
                        count: entries.length,
                        name: folderNameOf(shownFolder, roots),
                      }
                }
                now={clock()}
                onOpen={open}
                onPutBack={putBack}
                onTrash={() => {
                  remove(false);
                }}
                picked={chosen}
                previews={previews}
                roots={roots}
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
          onClosed={() => {
            if (selection.at !== undefined) {
              fileAt(scroller.current, selection.at)?.focus();
            }
          }}
          onOpen={open}
          onStep={(by) => {
            walk(by, false);
          }}
          previews={previews}
          service={service}
        />
        {menu !== undefined && (
          <FileMenu
            act={{
              onCompress: () => {
                compress(chosen);
              },
              onCopy: () => {
                carry(false);
              },
              onCopyPath: () => {
                copyText(chosen.map(({ path }) => path).join("\n"));
              },
              onCut: () => {
                carry(true);
              },
              onDeleteForever: () => {
                remove(true);
              },
              onExtract: () => {
                if (single !== undefined) {
                  arrange.extract(single.path);
                }
              },
              onNewFolder: afterMenu(() => {
                newFolder();
              }),
              onOpen: (app) => {
                for (const entry of chosen) {
                  open(entry, app);
                }
              },
              onPaste: () => {
                const carried = clip.read();
                if (carried !== undefined) {
                  paste(carried);
                }
              },
              onPin: () => {
                if (single !== undefined) {
                  if (pinned.includes(single.path)) {
                    pinAct.onUnpin(single.path);
                  } else {
                    pinAct.onPin(single.path);
                  }
                }
              },
              onPreview: afterMenu(() => {
                setLarge(true);
              }),
              onPutBack: putBack,
              onRename: afterMenu(rename),
              onReveal: () => {
                const parent = single && parentOf(single.path);
                if (single !== undefined && parent !== undefined) {
                  go(Place.Folder(parent), pickedOnly(single.path));
                }
              },
              onTerminal: () => {
                openTerminal(single?.path ?? shownFolder);
              },
              onTrash: () => {
                remove(false);
              },
            }}
            at={menu.at}
            entry={menu.entry}
            gathered={searching || trail.at.kind !== PlaceKind.Folder}
            onClose={() => {
              setMenu((shown) => shown && { ...shown, open: false });
            }}
            onClosed={() => {
              const { after } = menu;
              setMenu(undefined);
              if (after !== undefined) {
                // The menu gives the focus back just after this.
                setTimeout(() => {
                  after();
                });
              }
            }}
            open={menu.open}
            pastes={clip.read() !== undefined}
            picked={chosen.length}
            pinned={single && isPinned(single, items)}
            service={service}
          />
        )}
        <KeysDialog
          onClose={() => {
            vim.onKeysShown(false);
          }}
          open={vim.keysShown}
        />
        {question !== undefined && <QuestionDialog question={question} />}
        {unlocking !== undefined && (
          <UnlockDialog
            drive={unlocking}
            onClose={() => {
              setUnlocking(undefined);
            }}
            onFailed={(error) => {
              setUnlocking(undefined);
              tellFailed(`Couldn't open ${unlocking.name}`, error);
            }}
            onOpened={(path) => {
              setUnlocking(undefined);
              go(Place.Folder(path));
            }}
            unlock={source.unlock}
          />
        )}
        <TextToaster label="Messages" />
      </div>
    </Toaster.Provider>
  );
};

/** The one after `paths` in `order`, or else before, for when they go. */
const besideAll = (
  order: readonly string[],
  paths: readonly string[],
): string | undefined => {
  const going = new Set(paths);
  const last = order.findLastIndex((path) => going.has(path));
  return (
    order.slice(last + 1).find((path) => !going.has(path)) ??
    order.slice(0, Math.max(last, 0)).findLast((path) => !going.has(path))
  );
};

/** What `act` makes of `from`, done `times` times. */
const repeated = <T,>(from: T, times: number, act: (each: T) => T): T => {
  let at = from;
  for (let time = 0; time < times; time++) {
    const to = act(at);
    if (to === at) {
      break;
    }
    at = to;
  }
  return at;
};

const rootsOf = (home: string, drives: readonly Drive[]): readonly Crumb[] => [
  { name: "Home", path: home },
  ...drives.flatMap(({ name, path }) =>
    path === undefined ? [] : [{ name, path }],
  ),
];

/** Whether `entry` is pinned, or `undefined` if it can't be. */
const isPinned = (
  { kind, path, was }: Entry,
  items: readonly (readonly PlaceItem[])[],
): boolean | undefined => {
  const item = items
    .flat()
    .find(({ place }) => place !== undefined && folderOf(place) === path);
  return kind === EntryKind.Folder &&
    was === undefined &&
    (item === undefined || item.pinned === true)
    ? item !== undefined
    : undefined;
};

/** Whether all of `paths` are on the drive that `folder` is on. */
const staysOnDrive = (
  paths: readonly string[],
  folder: string,
  roots: readonly Crumb[],
): boolean => {
  const drive = driveAt(folder, roots);
  return paths.every((path) => driveAt(path, roots) === drive);
};

/** The drive `path` is on, or `undefined` for the computer's own. */
const driveAt = (
  path: string,
  [, ...drives]: readonly Crumb[],
): string | undefined =>
  drives.find((drive) => isWithin(path, drive.path))?.path;

/** The folder searched from `place`: a root, or a folder in none. */
const searchedFrom = (
  place: Place,
  home: string,
  roots: readonly Crumb[],
): string => {
  const folder = folderOf(place) ?? home;
  const { path } = rootOf(folder, roots);
  return path === "/" ? folder : path;
};

const foundTitle = (count: number, { contents, more }: Finds): string => {
  if (contents.kind === ContentsKind.Loading) {
    return "Searching…";
  } else {
    return count === 1 && !more
      ? "1 result"
      : `${count}${more ? "+" : ""} results`;
  }
};

/** A window too narrow for the places beside the files. */
const NARROW = "@container (max-width: 42rem)";

/** A window too narrow for the preview too. */
const SNUG = "@container (max-width: 60rem)";

const windowStyles = css({
  backgroundColor: "page",
  blockSize: "100%",
  color: "foreground",
  containerName: "app",
  containerType: "inline-size",
  userSelect: "none",
});

const layoutStyles = grid({
  "&[data-preview]": {
    gridTemplateColumns: "{spacing.56} minmax(0, 1fr) {spacing.76}",
  },
  [NARROW]: {
    "&, &[data-preview]": { gridTemplateColumns: "minmax(0, 1fr)" },
    gridTemplateRows: "auto minmax(0, 1fr)",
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
  [NARROW]: { borderInlineEndStyle: "none" },
  borderInlineEnd: "1px solid {colors.divider}",
  minBlockSize: 0,
});

const mainStyles = vstack({
  alignItems: "stretch",
  gap: 0,
  minBlockSize: 0,
  minInlineSize: 0,
  position: "relative",
});

const paneStyles = css({ [SNUG]: { display: "none" }, minBlockSize: 0 });

const scrollerStyles = css({
  ...DROPPING,
  flexGrow: 1,
  minBlockSize: 0,
  overflowY: "auto",
  padding: 4,
  // The last files scroll clear of the bar over them, and a list's first of
  // its column names.
  paddingBlockEnd: 16,
  position: "relative",
  scrollPaddingBlockEnd: 16,
  scrollPaddingBlockStart: 9,
});
