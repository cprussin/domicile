import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { Point } from "@domicile-desktop/sdk-component-library/ContextMenu";
import { ContextMenu } from "@domicile-desktop/sdk-component-library/ContextMenu";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import {
  createToastManager,
  TextToaster,
  Toaster,
} from "@domicile-desktop/sdk-component-library/Toaster";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr/ClockCounterClockwise";
import { CookieIcon } from "@phosphor-icons/react/dist/ssr/Cookie";
import { LinkIcon } from "@phosphor-icons/react/dist/ssr/Link";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import { TrashIcon } from "@phosphor-icons/react/dist/ssr/Trash";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { grid } from "../styled-system/patterns";
import type { Browser } from "./browser";
import { ClearDataDialog } from "./ClearDataDialog";
import { startOfDay } from "./day";
import { domain } from "./domain";
import { groupByDay } from "./entries";
import type { Failure } from "./failure";
import { FailedTask } from "./failure";
import { Header } from "./Header";
import { HistoryList } from "./HistoryList";
import type { Entry } from "./history-page";
import { ImportDialog } from "./ImportDialog";
import { importedTitle } from "./import-source";
import { ListFoot } from "./ListFoot";
import { LoadingRows } from "./LoadingRows";
import { RemoveDialog } from "./RemoveDialog";
import { focusPastRow, focusRow } from "./row-focus";
import { SelectionBar } from "./SelectionBar";
import { Sidebar } from "./Sidebar";
import { toggleSelection } from "./selection";
import { topSites } from "./sites";
import { useDebounced } from "./useDebounced";
import { useHistory } from "./useHistory";

/** How long typing must pause before the list searches. */
const SEARCH_DELAY_MS = 150;

/** How many sites the sidebar offers. */
const SITES = 8;

/** How long a toast stays. */
const TOAST_MS = 4000;

type Props = {
  browser: Browser;
  now?: (() => number) | undefined;
};

/** What the list is narrowed to. */
type Filter = {
  /** The newest day listed; the latest if `undefined`. */
  day: number | undefined;
  /** The one site listed; every site if `undefined`. */
  site: string | undefined;
};

const NO_FILTER: Filter = { day: undefined, site: undefined };

/**
 * The History page: the list, beside its search, calendar and sites, and the
 * dialogs around it. In a narrow window the search is over the list.
 */
export const App = ({ browser, now = Date.now }: Props) => {
  const [toasts] = useState(createToastManager);
  const [search, setSearch] = useState("");
  const text = useDebounced(search, SEARCH_DELAY_MS);
  const [filter, setFilter] = useState(NO_FILTER);
  const history = useHistory({ ...filter, browser, now, text });
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<string | undefined>(undefined);
  const [menu, setMenu] = useState<{ at: Point; entry: Entry } | undefined>(
    undefined,
  );
  const [removing, setRemoving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [importing, setImporting] = useState(false);
  const scroller = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const { entries, failure, leaving, loaded, loadMore, remove, settle } =
    history;
  const days = useMemo(() => groupByDay(entries), [entries]);
  const order = useMemo(() => entries.map((entry) => entry.id), [entries]);
  // The rows of every site, last seen, so picking one keeps the others offered.
  const [everySite, setEverySite] = useState(entries);
  if (
    loaded !== undefined &&
    loaded.site === undefined &&
    everySite !== entries
  ) {
    setEverySite(entries);
  }
  const sites = useMemo(() => topSites(everySite, SITES), [everySite]);
  const visited = useMemo(
    () => new Set(everySite.map((entry) => entry.day)),
    [everySite],
  );
  // Rows that were removed or reloaded away drop out of the selection.
  const selected = useMemo(
    () => checked.intersection(new Set(order)).difference(leaving),
    [checked, order, leaving],
  );

  const report = useCallback(
    (title: string) => (cause: unknown) => {
      toasts.add({
        description: cause instanceof Error ? cause.message : String(cause),
        timeout: TOAST_MS,
        title,
        type: "danger",
      });
    },
    [toasts],
  );

  // The last failure toasted, so a change in the rows doesn't toast it again.
  const reported = useRef<Failure | undefined>(undefined);
  useEffect(() => {
    if (
      failure !== undefined &&
      failure !== reported.current &&
      entries.length > 0
    ) {
      reported.current = failure;
      report("Couldn't update your history")(failure.error);
    }
  }, [entries.length, failure, report]);

  const onToggle = useCallback(
    (id: string, shift: boolean) => {
      setChecked((current) =>
        toggleSelection(current, order, {
          anchor: shift ? anchor : undefined,
          id,
        }),
      );
      setAnchor(id);
    },
    [anchor, order],
  );

  const openInNewWindow = useCallback(
    (entry: Entry) => {
      browser
        .openInNewWindow(entry.url)
        .catch(report("Couldn't open a new window"));
    },
    [browser, report],
  );

  const clearSelection = useCallback(() => {
    setChecked(new Set());
    setAnchor(undefined);
  }, []);

  const toTop = () => {
    scroller.current?.scrollTo({ top: 0 });
  };
  const searchFor = (value: string) => {
    setSearch(value);
    toTop();
  };
  const narrowTo = (change: Partial<Filter>) => {
    setFilter((current) => ({ ...current, ...change }));
    toTop();
  };
  // For a button that goes once pressed, which would drop focus.
  const focusHeading = () => {
    heading.current?.focus({ preventScroll: true });
  };
  const onDay = (day: number | undefined) => {
    narrowTo({ day });
  };
  const onSite = (site: string | undefined) => {
    narrowTo({ site });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        selected.size > 0 &&
        !isTextField(event.target) &&
        !isOverList(event.target)
      ) {
        if (event.key === "Delete") {
          event.preventDefault();
          setRemoving(true);
        } else if (event.key === "Escape") {
          clearSelection();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [clearSelection, selected]);

  return (
    <Toaster.Provider toastManager={toasts}>
      <div className={pageStyles}>
        <div className={layoutStyles}>
          <Sidebar
            {...filter}
            onClearData={() => {
              setClearing(true);
            }}
            onDay={onDay}
            onImport={() => {
              setImporting(true);
            }}
            onSearch={searchFor}
            onSite={onSite}
            search={search}
            sites={sites}
            today={startOfDay(now())}
            visited={visited}
          />
          <main className={scrollerStyles} ref={scroller} tabIndex={-1}>
            <div className={columnStyles}>
              <Header
                {...filter}
                heading={heading}
                onDay={(day) => {
                  onDay(day);
                  focusHeading();
                }}
                onSite={(site) => {
                  onSite(site);
                  focusHeading();
                }}
              />
              <Content
                history={history}
                list={
                  <HistoryList
                    days={days}
                    leaving={leaving}
                    menuFor={menu?.entry.id}
                    now={now()}
                    onLeft={(id) => {
                      if (scroller.current !== null) {
                        focusPastRow(scroller.current, id);
                      }
                      settle(id);
                    }}
                    onMenu={(entry, at) => {
                      setMenu({ at, entry });
                    }}
                    onOpenInNewWindow={openInNewWindow}
                    onToggle={onToggle}
                    search={text}
                    selected={selected}
                  />
                }
                narrowed={
                  text !== "" ||
                  filter.day !== undefined ||
                  filter.site !== undefined
                }
                onImport={() => {
                  setImporting(true);
                }}
                onLoadMore={loadMore}
                onShowAll={() => {
                  searchFor("");
                  setFilter(NO_FILTER);
                  focusHeading();
                }}
              />
            </div>
          </main>
        </div>
        <SelectionBar
          count={selected.size}
          onCancel={() => {
            // The bar goes, and its button with it.
            if (scroller.current !== null && anchor !== undefined) {
              focusRow(scroller.current, anchor);
            }
            clearSelection();
          }}
          onDelete={() => {
            setRemoving(true);
          }}
        />
        {menu !== undefined && (
          <ContextMenu
            at={menu.at}
            label={`Actions for ${menu.entry.title === "" ? menu.entry.url : menu.entry.title}`}
            onOpenChange={(open) => {
              if (!open) {
                setMenu(undefined);
              }
            }}
            open
          >
            <ContextMenu.Item
              icon={<ArrowSquareOutIcon />}
              onClick={() => {
                openInNewWindow(menu.entry);
              }}
            >
              Open in new window
            </ContextMenu.Item>
            <ContextMenu.Item
              icon={<LinkIcon />}
              onClick={() => {
                browser
                  .copyText(menu.entry.url)
                  .then(() => {
                    toasts.add({ timeout: TOAST_MS, title: "Link copied" });
                  })
                  .catch(report("Couldn't copy the link"));
              }}
            >
              Copy link
            </ContextMenu.Item>
            <ContextMenu.Separator />
            <ContextMenu.Item
              icon={<MagnifyingGlassIcon />}
              onClick={() => {
                searchFor("");
                onSite(domain(menu.entry.url));
              }}
            >
              More from this site
            </ContextMenu.Item>
            <ContextMenu.Item
              icon={<CookieIcon />}
              onClick={() => {
                const site = domain(menu.entry.url);
                browser
                  .clearSiteData(menu.entry.url)
                  .then(() => {
                    toasts.add({
                      timeout: TOAST_MS,
                      title: `Cookies cleared for ${site}`,
                    });
                  })
                  .catch(report("Couldn't clear the site's cookies"));
              }}
            >
              Clear cookies for this site
            </ContextMenu.Item>
            <ContextMenu.Item
              icon={<TrashIcon />}
              onClick={() => {
                remove(new Set([menu.entry.id]));
              }}
            >
              Remove from history
            </ContextMenu.Item>
          </ContextMenu>
        )}
        <RemoveDialog
          count={selected.size}
          onConfirm={() => {
            remove(selected);
            clearSelection();
            setRemoving(false);
          }}
          onOpenChange={setRemoving}
          open={removing}
        />
        <ClearDataDialog
          now={now}
          onCleared={() => {
            toasts.add({
              description: "The data you chose is gone from this browser.",
              timeout: TOAST_MS,
              title: "Browsing data cleared",
            });
          }}
          onFailed={report("Couldn't clear browsing data")}
          onOpenChange={setClearing}
          open={clearing}
          removeBrowsingData={browser.removeBrowsingData}
        />
        <ImportDialog
          importHistory={browser.importHistory}
          importSources={browser.importSources}
          onFailed={report("Couldn't import the history")}
          onImported={(added, source) => {
            toasts.add({
              description: `From ${source.from}, ${source.profile}.`,
              timeout: TOAST_MS,
              title: importedTitle(added),
            });
          }}
          onOpenChange={setImporting}
          onRemoved={() => {
            toasts.add({
              description:
                "The visits you made here are still in your history.",
              timeout: TOAST_MS,
              title: "Imported history removed",
            });
          }}
          onRemoveFailed={report("Couldn't remove the imported history")}
          open={importing}
          removeImportedHistory={browser.removeImportedHistory}
        />
        <TextToaster label="Notifications" />
      </div>
    </Toaster.Provider>
  );
};

type ContentProps = {
  history: ReturnType<typeof useHistory>;
  list: ReactNode;
  /** Whether a search, a day or a site narrows the list. */
  narrowed: boolean;
  onImport: () => void;
  onLoadMore: () => void;
  /** Drops what narrows the list. */
  onShowAll: () => void;
};

/** The list, or what stands in for it while loading, empty or failed. */
const Content = ({
  history: { complete, entries, failure, loading, retry },
  list,
  narrowed,
  onImport,
  onLoadMore,
  onShowAll,
}: ContentProps) => {
  if (entries.length === 0 && failure !== undefined) {
    return (
      <EmptyState
        hint={
          failure.error instanceof Error
            ? failure.error.message
            : String(failure.error)
        }
        title="Couldn't load your history"
        tone="warning"
      />
    );
  } else if (entries.length === 0 && loading) {
    return <LoadingRows />;
  } else if (entries.length > 0 || !complete) {
    // A page of the history can hold no row for a site, with more to come.
    return (
      <>
        {list}
        <ListFoot
          complete={complete}
          failed={
            failure?.task === FailedTask.LoadMore ||
            failure?.task === FailedTask.Reload
          }
          loading={loading}
          onLoadMore={onLoadMore}
          onRetry={retry}
        />
      </>
    );
  } else if (narrowed) {
    return (
      <EmptyState
        action={
          <Button onClick={onShowAll} size="sm" variant="outline">
            Show everything
          </Button>
        }
        icon={MagnifyingGlassIcon}
        title="No pages found"
      />
    );
  } else {
    return (
      <EmptyState
        action={
          <Button onClick={onImport} size="sm" variant="outline">
            Import from another browser
          </Button>
        }
        hint="Pages you visit show up here, newest first."
        icon={ClockCounterClockwiseIcon}
        title="Your history is empty"
      />
    );
  }
};

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/** Whether `target` is in a dialog or a menu, whose keys are its own. */
const isOverList = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest('[role="dialog"], [role="menu"]') !== null;

/** A window too narrow for the sidebar and the list beside it. */
const NARROW = "@container (max-width: 42rem)";

const pageStyles = css({
  backgroundColor: "page",
  blockSize: "100dvh",
  color: "foreground",
  containerType: "inline-size",
});

const layoutStyles = grid({
  [NARROW]: {
    gridTemplateColumns: "minmax(0, 1fr)",
    gridTemplateRows: "auto minmax(0, 1fr)",
  },
  blockSize: "100%",
  gap: 0,
  gridTemplateColumns: "{spacing.60} minmax(0, 1fr)",
  overflow: "hidden",
});

const scrollerStyles = css({
  [NARROW]: { paddingInline: 3 },
  outline: "none",
  overflowY: "auto",
  paddingBlockEnd: 28,
  paddingInline: 8,
  scrollPaddingBlock: 14,
});

const columnStyles = css({
  marginInline: "auto",
  maxInlineSize: 200,
  paddingBlockStart: 8,
});
