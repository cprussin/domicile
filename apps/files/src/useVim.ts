import type { RefObject } from "react";
import { useMemo, useState } from "react";

import type { Rename } from "./arrange";
import { Caret } from "./EntryName";
import type { Entry } from "./entry";
import { EntryKind, entryOf, Sort } from "./entry";
import type { FilesService } from "./files-service";
import type { Marks } from "./marks";
import { columnsShown, screenOf, scrollTo } from "./on-screen";
import { nameOf, Place, parentOf } from "./place";
import type { Selection } from "./selection";
import { extendedTo, pickedAll, pickedOnly } from "./selection";
import type { Look } from "./store";
import { View } from "./store";
import type { Asked, Move } from "./vim-keys";
import {
  Act,
  AskedKind,
  hintsOf,
  keyOf,
  Motion,
  Operator,
  ReadKind,
  readKeys,
} from "./vim-keys";
import type { ReadLine } from "./vim-line";
import {
  completionsOf,
  foundIn,
  globbedIn,
  Line,
  pathOf,
  readLine,
  renamesOf,
} from "./vim-line";
import type { Letter } from "./vim-motion";
import { goalOf, letterOf } from "./vim-motion";
import { subjectAt } from "./words";

/** What moving does to what is picked. */
export enum Mode {
  /** Picks the file gone to, and no other. */
  Normal,
  /** Picks every file from the first to the one gone to. */
  Visual,
  /** Picks none, for files to be picked one by one. */
  Tagging,
}

/** What the line at the bottom is typed for. */
export enum LineKind {
  Command,
  Find,
}

/** What the keys do to files and the window. */
export type VimAct = {
  carry: (cut: boolean, paths: readonly string[]) => void;
  copyText: (text: string) => void;
  go: (place: Place, pick?: Selection) => void;
  look: (look: Look) => void;
  makeFolder: (name: string) => void;
  open: (entry: Entry) => void;
  /** Pastes in `folder`, or gives `false` when there is nothing to paste. */
  paste: (folder: string) => boolean;
  pick: (selection: Selection) => void;
  quit: () => void;
  redo: (times: number) => void;
  rename: (path: string, caret: Caret) => void;
  renameAll: (renames: readonly Rename[]) => void;
  /** Searches for `text`, or goes to the search field. */
  search: (text: string | undefined) => void;
  step: (by: -1 | 1, times: number) => void;
  terminal: () => void;
  transfer: (
    type: "copy" | "move",
    paths: readonly string[],
    into: string,
  ) => void;
  trash: (paths: readonly string[], forever: boolean) => void;
  undo: (times: number) => void;
  unzip: (path: string) => void;
  up: (times: number) => void;
  zip: (entries: readonly Entry[], name: string | undefined) => void;
};

type Options = {
  act: VimAct;
  downloads: string | undefined;
  entries: readonly Entry[];
  /** The folder shown, if one is. */
  folder: string | undefined;
  home: string;
  /** Whether the files are in the trash, where they stay as they are. */
  inTrash: boolean;
  /** Whether the files are rows, not tiles. */
  list: boolean;
  look: Look;
  marks: Marks;
  mode: Mode;
  onMode: (mode: Mode) => void;
  scroller: RefObject<HTMLElement | null>;
  /** Whether the files are what a search found. */
  searching: boolean;
  selection: Selection;
  service: Pick<FilesService, "list">;
};

/** What the last key came to, and whether it could not do what it was for. */
export type Said = { text: string; wrong: boolean };

/** The vim-style keys, as the window shows them. */
export type Vim = {
  hints: readonly { rest: string; says: string }[];
  /** The keys pressed that ask for nothing yet. */
  keys: string;
  /** Whether the list of keys shows. */
  keysShown: boolean;
  line: LineKind | undefined;
  /** How many files the last find found. */
  matches: number;
  mode: Mode;
  said: Said | undefined;
  /** Lines run before, the last last. */
  history: readonly string[];
  complete: (text: string) => Promise<readonly string[]>;
  onKeysShown: (shown: boolean) => void;
  /** Goes to the first find as it is typed. */
  onFind: (text: string) => void;
  /** Runs the line, or with `undefined` leaves it. */
  onLine: (text: string | undefined) => void;
  /** Takes a key, or gives `false`. */
  press: (event: KeyboardEvent) => boolean;
};

/** What `.` does again. */
type Again = Asked | ReadLine;

export const useVim = ({
  act,
  downloads,
  entries,
  folder,
  home,
  inTrash,
  list,
  look,
  marks,
  mode,
  onMode,
  scroller,
  searching,
  selection,
  service,
}: Options): Vim => {
  const [keys, setKeys] = useState<readonly string[]>([]);
  const [line, setLine] = useState<LineKind | undefined>(undefined);
  const [said, setSaid] = useState<Said | undefined>(undefined);
  const [find, setFind] = useState("");
  const [letter, setLetter] = useState<Letter | undefined>(undefined);
  const [again, setAgain] = useState<Again | undefined>(undefined);
  /** What a visual range last picked. */
  const [reselect, setReselect] = useState<Selection | undefined>(undefined);
  const [keysShown, setKeysShown] = useState(false);
  const [lines, setLines] = useState<Record<LineKind, readonly string[]>>({
    [LineKind.Command]: [],
    [LineKind.Find]: [],
  });
  /** What was picked when a find began. */
  const [before, setBefore] = useState(selection);

  const names = useMemo(() => entries.map(({ name }) => name), [entries]);
  const order = useMemo(() => entries.map(({ path }) => path), [entries]);
  const found = useMemo(
    () =>
      // All that a search found is found.
      searching && find === "" ? [...names.keys()] : foundIn(names, find),
    [find, names, searching],
  );

  const indexOf = (path: string | undefined) => {
    const index = path === undefined ? -1 : order.indexOf(path);
    return index === -1 ? undefined : index;
  };
  const at = indexOf(selection.at);
  const say = (text: string) => {
    setSaid({ text, wrong: false });
  };
  const refuse = (text: string) => {
    setSaid({ text, wrong: true });
  };

  /** Moves to a file from `from`, picking as the mode does. */
  const moveTo = (index: number, from = selection) => {
    const path = order[index];
    if (path !== undefined) {
      switch (mode) {
        case Mode.Normal: {
          act.pick(pickedOnly(path));
          break;
        }
        case Mode.Visual: {
          act.pick(extendedTo(from, order, path));
          break;
        }
        case Mode.Tagging: {
          act.pick({ ...from, at: path });
          break;
        }
      }
    }
  };

  const goal = (move: Move): number | undefined => {
    const to = goalOf(move, {
      at,
      columns: list ? 1 : columnsShown(scroller.current),
      found,
      letter,
      names,
      onScreen: () => screenOf(scroller.current),
    });
    setLetter((last) => letterOf(move) ?? last);
    if (to === undefined && names.length > 0) {
      refuse("Nothing found");
    }
    return to;
  };

  const picked = () => {
    const chosen = entries.filter(({ path }) => selection.paths.has(path));
    const current = at === undefined ? undefined : entries[at];
    return chosen.length === 0 && current !== undefined ? [current] : chosen;
  };
  const between = (one: number, other: number) =>
    entries.slice(Math.min(one, other), Math.max(one, other) + 1);

  /** Ends a visual range, on its first file. */
  const settle = (paths: readonly string[]) => {
    if (mode === Mode.Visual) {
      setReselect(selection);
    }
    onMode(Mode.Normal);
    act.pick({ ...pickedAll(paths), at: paths[0] });
  };

  const operate = (operator: Operator, files: readonly Entry[]) => {
    const paths = files.map(({ path }) => path);
    if (inTrash && operator !== Operator.Trash) {
      refuse(PUT_BACK);
    } else if (paths.length > 0) {
      settle(paths);
      switch (operator) {
        case Operator.Yank:
        case Operator.Cut: {
          const cut = operator === Operator.Cut;
          act.carry(cut, paths);
          say(`${subjectAt(paths)} ${cut ? "cut" : "copied"}`);
          break;
        }
        case Operator.Trash: {
          act.trash(paths, false);
          break;
        }
      }
    }
  };

  const mark = (letter: string) => {
    if (folder === undefined) {
      refuse("Only a folder can be marked");
    } else {
      marks.write({
        ...marks.read(),
        [letter]: { file: selection.at, folder },
      });
      say(`Marked ${letter}`);
    }
  };
  const toMark = (letter: string) => {
    const marked = marks.read()[letter];
    if (marked === undefined) {
      refuse(`Nothing is marked ${letter}`);
    } else {
      act.go(
        Place.Folder(marked.folder),
        marked.file === undefined ? undefined : pickedOnly(marked.file),
      );
    }
  };

  const paste = (into: string | undefined) => {
    if (into === undefined) {
      refuse("Files can't be pasted here");
    } else if (!act.paste(into)) {
      refuse("Nothing to paste");
    }
  };
  const rename = (caret: Caret) => {
    const [entry] = picked();
    if (entry !== undefined) {
      act.rename(entry.path, caret);
    }
  };
  /** Copies text about what is picked. */
  const copyText = (what: string, textOf: (entry: Entry) => string) => {
    const files = picked();
    if (files.length > 0) {
      act.copyText(files.map(textOf).join("\n"));
      say(files.length === 1 ? `${what} copied` : `${what}s copied`);
    }
  };
  /** Picks `times` files, or takes them off, and goes on to the next. */
  const tag = (times: number) => {
    const start = at ?? 0;
    const paths = between(start, start + times - 1).map(({ path }) => path);
    const others = mode === Mode.Tagging ? selection.paths : new Set<string>();
    const next = order[Math.min(start + times, order.length - 1)];
    onMode(Mode.Tagging);
    act.pick({
      anchor: next,
      at: next,
      paths: others.symmetricDifference(new Set(paths)),
    });
  };
  const open = (kind: LineKind) => {
    setBefore(selection);
    setLine(kind);
  };

  const doAct = (what: Act, count: number | undefined) => {
    const times = count ?? 1;
    switch (what) {
      case Act.Again: {
        if (again !== undefined) {
          if ("line" in again) {
            run(again);
          } else {
            perform(again);
          }
        }
        break;
      }
      case Act.Back: {
        act.step(-1, times);
        break;
      }
      case Act.CommandLine: {
        open(LineKind.Command);
        break;
      }
      case Act.CopyFolder: {
        copyText("Folder path", ({ path }) => parentOf(path) ?? "/");
        break;
      }
      case Act.CopyName: {
        copyText("Name", ({ name }) => name);
        break;
      }
      case Act.CopyPath: {
        copyText("Path", ({ path }) => path);
        break;
      }
      case Act.Downloads: {
        if (downloads === undefined) {
          refuse("There's no Downloads folder");
        } else {
          act.go(Place.Folder(downloads));
        }
        break;
      }
      case Act.Find: {
        open(LineKind.Find);
        break;
      }
      case Act.Forward: {
        act.step(1, times);
        break;
      }
      case Act.Hidden: {
        act.look({ ...look, hidden: !look.hidden });
        break;
      }
      case Act.Home: {
        act.go(Place.Folder(home));
        break;
      }
      case Act.Keys: {
        setKeysShown(true);
        break;
      }
      case Act.Open: {
        for (const entry of picked()) {
          act.open(entry);
        }
        break;
      }
      case Act.Paste: {
        paste(folder);
        break;
      }
      case Act.PasteInto: {
        const [into] = picked();
        paste(
          into?.kind === EntryKind.Folder && !inTrash ? into.path : undefined,
        );
        break;
      }
      case Act.Preview: {
        act.look({ ...look, preview: !look.preview });
        break;
      }
      case Act.Quit: {
        act.quit();
        break;
      }
      case Act.Recent: {
        act.go(Place.Recent());
        break;
      }
      case Act.Redo: {
        act.redo(times);
        break;
      }
      case Act.Rename: {
        rename(Caret.Stem);
        break;
      }
      case Act.RenameAll: {
        rename(Caret.All);
        break;
      }
      case Act.RenameEnd: {
        rename(Caret.End);
        break;
      }
      case Act.RenameStart: {
        rename(Caret.Start);
        break;
      }
      case Act.RenameStem: {
        rename(Caret.StemEnd);
        break;
      }
      case Act.Reselect: {
        if (reselect !== undefined) {
          onMode(Mode.Visual);
          act.pick(reselect);
        }
        break;
      }
      case Act.ScrollBottom: {
        scrollTo(scroller.current, selection.at, "end");
        break;
      }
      case Act.ScrollMiddle: {
        scrollTo(scroller.current, selection.at, "center");
        break;
      }
      case Act.ScrollTop: {
        scrollTo(scroller.current, selection.at, "start");
        break;
      }
      case Act.Search: {
        act.search(undefined);
        break;
      }
      case Act.SortKind: {
        act.look({ ...look, sort: Sort.Kind });
        break;
      }
      case Act.SortLargest: {
        act.look({ ...look, sort: Sort.Largest });
        break;
      }
      case Act.SortName: {
        act.look({ ...look, sort: Sort.Name });
        break;
      }
      case Act.SortNewest: {
        act.look({ ...look, sort: Sort.Newest });
        break;
      }
      case Act.SwapEnds: {
        act.pick({
          ...selection,
          anchor: selection.at,
          at: selection.anchor,
        });
        break;
      }
      case Act.Tag: {
        tag(times);
        break;
      }
      case Act.Terminal: {
        act.terminal();
        break;
      }
      case Act.ToTrash: {
        act.go(Place.Trash());
        break;
      }
      case Act.Undo: {
        act.undo(times);
        break;
      }
      case Act.Up: {
        act.up(times);
        break;
      }
      case Act.View: {
        act.look({
          ...look,
          view: look.view === View.Grid ? View.List : View.Grid,
        });
        break;
      }
      case Act.Visual: {
        if (mode === Mode.Visual) {
          leaveMode();
        } else {
          onMode(Mode.Visual);
          moveToVisual(Math.min((at ?? 0) + times - 1, order.length - 1));
        }
        break;
      }
    }
  };
  /** Starts a range at the file here, up to another. */
  const moveToVisual = (index: number) => {
    const [start, end] = [order[at ?? 0], order[index]];
    if (start !== undefined && end !== undefined) {
      act.pick(extendedTo(pickedOnly(start), order, end));
    }
  };
  /** Goes back to picking one at a time, at the file here. */
  const leaveMode = () => {
    if (mode === Mode.Visual) {
      setReselect(selection);
    }
    onMode(Mode.Normal);
    act.pick(selection.at === undefined ? selection : pickedOnly(selection.at));
  };

  const move = (asked: Move) => {
    // A list has nothing beside a file but the folders around it.
    if (list && mode === Mode.Normal && asked.motion === Motion.Left) {
      act.up(asked.count ?? 1);
    } else if (list && mode === Mode.Normal && asked.motion === Motion.Right) {
      doAct(Act.Open, undefined);
    } else {
      const to = goal(asked);
      if (to !== undefined) {
        moveTo(to);
      }
    }
  };

  const perform = (asked: Asked) => {
    if (isChange(asked)) {
      setAgain(asked);
    }
    switch (asked.kind) {
      case AskedKind.Act: {
        doAct(asked.act, asked.count);
        break;
      }
      case AskedKind.Mark: {
        mark(asked.letter);
        break;
      }
      case AskedKind.Move: {
        move(asked);
        break;
      }
      case AskedKind.Operate: {
        const { count, operator, reach } = asked;
        const start = at ?? 0;
        if (reach !== undefined) {
          const to = goal(reach);
          operate(operator, to === undefined ? [] : between(start, to));
        } else if (count === undefined) {
          operate(operator, picked());
        } else {
          operate(operator, between(start, start + count - 1));
        }
        break;
      }
      case AskedKind.ToMark: {
        toMark(asked.letter);
        break;
      }
    }
  };

  /** The places a path is typed from. */
  const from = { folder: folder ?? home, home };

  /** Goes to a folder, or opens a file, once it is known to be there. */
  const visit = (given: string, files: boolean) => {
    const path = pathOf(given, from);
    const missing = () => {
      refuse(`There's no ${files ? "file or folder" : "folder"} ${given}`);
    };
    const parent = parentOf(path);
    if (parent === undefined) {
      act.go(Place.Folder(path));
    } else {
      service.list(parent).then(({ items }) => {
        const item = items.find(({ name }) => name === nameOf(path));
        if (item?.kind === "folder") {
          act.go(Place.Folder(path));
        } else if (item !== undefined && files) {
          act.go(Place.Folder(parent), pickedOnly(path));
          act.open(entryOf(path, item));
        } else {
          missing();
        }
      }, missing);
    }
  };

  const setLook = (word: string) => {
    const next = LOOKS[word];
    if (next === undefined) {
      refuse(`${word} can't be set`);
    } else {
      act.look({ ...look, ...next });
    }
  };

  const run = (read: ReadLine) => {
    if (inTrash && NOT_IN_TRASH.has(read.line)) {
      refuse(PUT_BACK);
    } else {
      runHere(read);
    }
  };
  const runHere = (read: ReadLine) => {
    const { given, line: what, range, sure } = read;
    const files =
      range === undefined ? picked() : between(range.from, range.to);
    const paths = files.map(({ path }) => path);
    if (CHANGES.has(what)) {
      setAgain(read);
    }
    switch (what) {
      case Line.Cd: {
        if (given === "") {
          act.go(Place.Folder(home));
        } else {
          visit(given, false);
        }
        break;
      }
      case Line.Copy:
      case Line.Move: {
        if (given === "") {
          refuse("Which folder?");
        } else if (paths.length > 0) {
          onMode(Mode.Normal);
          act.transfer(
            what === Line.Copy ? "copy" : "move",
            paths,
            pathOf(given, from),
          );
        }
        break;
      }
      case Line.Cut: {
        operate(Operator.Cut, files);
        break;
      }
      case Line.DeleteMarks: {
        marks.write(
          Object.fromEntries(
            Object.entries(marks.read()).filter(
              ([letter]) => !given.includes(letter),
            ),
          ),
        );
        break;
      }
      case Line.Go: {
        if (range !== undefined) {
          moveTo(range.to);
        }
        break;
      }
      case Line.Keys: {
        setKeysShown(true);
        break;
      }
      case Line.MakeFolder: {
        act.makeFolder(given);
        break;
      }
      case Line.Open: {
        if (given === "") {
          doAct(Act.Open, undefined);
        } else {
          visit(given, true);
        }
        break;
      }
      case Line.Paste: {
        paste(folder);
        break;
      }
      case Line.Pick: {
        const matched = globbedIn(names, given).flatMap(
          (index) => order[index] ?? [],
        );
        if (matched.length === 0) {
          refuse(`No name matches ${given}`);
        } else {
          onMode(Mode.Tagging);
          act.pick(pickedAll(matched));
          say(`${subjectAt(matched)} picked`);
        }
        break;
      }
      case Line.Quit: {
        act.quit();
        break;
      }
      case Line.Redo: {
        act.redo(1);
        break;
      }
      case Line.Rename: {
        const [path] = paths;
        if (path !== undefined) {
          act.renameAll([{ name: given, path }]);
        }
        break;
      }
      case Line.Search: {
        act.search(given === "" ? undefined : given);
        break;
      }
      case Line.Set: {
        setLook(given);
        break;
      }
      case Line.Sort: {
        const sort = SORTS[given];
        if (sort === undefined) {
          refuse(`Files can't be sorted by ${given}`);
        } else {
          act.look({ ...look, sort });
        }
        break;
      }
      case Line.Substitute: {
        renamesOf(
          given,
          files.map(({ name }) => name),
        ).match({
          Err: refuse,
          Ok: (renames) => {
            onMode(Mode.Normal);
            act.renameAll(
              renames.flatMap(([index, name]) => {
                const path = paths[index];
                return path === undefined ? [] : [{ name, path }];
              }),
            );
          },
        });
        break;
      }
      case Line.Terminal: {
        act.terminal();
        break;
      }
      case Line.Trash: {
        if (sure) {
          onMode(Mode.Normal);
          act.trash(paths, true);
        } else {
          operate(Operator.Trash, files);
        }
        break;
      }
      case Line.Undo: {
        act.undo(1);
        break;
      }
      case Line.Unzip: {
        for (const path of paths) {
          act.unzip(path);
        }
        break;
      }
      case Line.Yank: {
        operate(Operator.Yank, files);
        break;
      }
      case Line.Zip: {
        if (files.length > 0) {
          onMode(Mode.Normal);
          act.zip(files, given === "" ? undefined : given);
        }
        break;
      }
    }
  };

  /** Goes to the first find from where it began. */
  const goToFind = (text: string) => {
    const places = foundIn(names, text);
    const start = indexOf(before.at) ?? 0;
    const place = places.find((each) => each >= start) ?? places[0];
    if (place === undefined) {
      act.pick(before);
    } else {
      moveTo(place, before);
    }
    return place;
  };

  return {
    complete: (text) =>
      completionsOf(text, {
        at: from,
        list: async (path) => {
          try {
            const { items } = await service.list(path);
            return items.map(({ kind, name }) => ({
              folder: kind === "folder",
              name,
            }));
          } catch {
            // The path is still being typed.
            return [];
          }
        },
      }),
    hints: MARK_KEYS.has(keys.at(-1) ?? "")
      ? Object.entries(marks.read()).map(([rest, { file, folder }]) => ({
          rest,
          says: nameOf(file ?? folder) || "/",
        }))
      : hintsOf(keys),
    history: line === undefined ? [] : lines[line],
    keys: keys.join(""),
    keysShown,
    line,
    matches: found.length,
    mode,
    onFind: (text) => {
      setFind(text);
      goToFind(text);
    },
    onKeysShown: setKeysShown,
    onLine: (text) => {
      setLine(undefined);
      if (line === LineKind.Find) {
        const [last = ""] = lines[LineKind.Find].slice(-1);
        // Nothing typed finds the last again, as vim does.
        const next = text === "" ? last : (text ?? last);
        setFind(next);
        if (text === undefined) {
          act.pick(before);
        } else if (goToFind(next) === undefined && next !== "") {
          refuse(`No name has ${next}`);
        }
      } else if (text !== undefined && text.trim() !== "") {
        readLine(text, { at: at ?? 0, count: order.length }).match({
          Err: refuse,
          Ok: run,
        });
      }
      if (line !== undefined && text !== undefined && text !== "") {
        setLines((current) => ({
          ...current,
          [line]: [...current[line].filter((each) => each !== text), text],
        }));
      }
    },
    press: (event) => {
      if (HELD.has(event.key)) {
        // The key it is held for comes next.
        return false;
      } else if (event.key === "Escape") {
        setSaid(undefined);
        if (keys.length > 0) {
          setKeys([]);
          return true;
        } else if (mode === Mode.Normal) {
          return false;
        } else {
          leaveMode();
          return true;
        }
      } else {
        const key = keyOf(event);
        if (key === undefined) {
          setKeys([]);
          return false;
        } else {
          const read = readKeys([...keys, key], mode === Mode.Visual);
          setSaid(undefined);
          switch (read.kind) {
            case ReadKind.Asked: {
              setKeys([]);
              perform(read.asked);
              return true;
            }
            case ReadKind.More: {
              setKeys([...keys, key]);
              return true;
            }
            case ReadKind.Nothing: {
              setKeys([]);
              return keys.length > 0;
            }
          }
        }
      }
    },
    said,
  };
};

/** Keys that do nothing alone. */
const HELD: ReadonlySet<string> = new Set([
  "Alt",
  "AltGraph",
  "CapsLock",
  "Control",
  "Meta",
  "Shift",
]);

/** Keys a mark's letter comes after. */
const MARK_KEYS: ReadonlySet<string> = new Set(["'", "`"]);

const SORTS: Partial<Record<string, Sort>> = {
  kind: Sort.Kind,
  largest: Sort.Largest,
  name: Sort.Name,
  newest: Sort.Newest,
};

const LOOKS: Partial<Record<string, Partial<Look>>> = {
  grid: { view: View.Grid },
  hidden: { hidden: true },
  list: { view: View.List },
  nohidden: { hidden: false },
  nopreview: { preview: false },
  preview: { preview: true },
};

/** Why a file in the trash is not changed: the trash would lose its place. */
const PUT_BACK = "Put it back first";

/** The lines that do nothing to a file in the trash. */
const NOT_IN_TRASH: ReadonlySet<Line> = new Set([
  Line.Copy,
  Line.Cut,
  Line.Move,
  Line.Rename,
  Line.Substitute,
  Line.Unzip,
  Line.Yank,
  Line.Zip,
]);

/** The lines that `.` does again. */
const CHANGES: ReadonlySet<Line> = new Set([
  Line.Copy,
  Line.Move,
  Line.Paste,
  Line.Substitute,
  Line.Trash,
  Line.Unzip,
  Line.Zip,
]);

/** Whether `.` does `asked` again. */
const isChange = (asked: Asked): boolean =>
  asked.kind === AskedKind.Operate
    ? asked.operator === Operator.Trash
    : asked.kind === AskedKind.Act &&
      (asked.act === Act.Paste || asked.act === Act.PasteInto);
