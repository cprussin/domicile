import { Button } from "@domicile-desktop/sdk-component-library/Button";
import {
  ChoiceList,
  RadioRow,
} from "@domicile-desktop/sdk-component-library/ChoiceRow";
import { EmptyState } from "@domicile-desktop/sdk-component-library/EmptyState";
import { Loading } from "@domicile-desktop/sdk-component-library/Loading";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import { BrowserIcon } from "@phosphor-icons/react/dist/ssr/Browser";
import { UserCircleIcon } from "@phosphor-icons/react/dist/ssr/UserCircle";
import type { CSSProperties } from "react";
import { useEffect, useState } from "react";

import { css } from "../styled-system/css";
import { flex, hstack } from "../styled-system/patterns";
import type { Browser } from "./browser";
import type {
  ImportProgress,
  ImportSource,
  ImportSources,
} from "./import-source";
import { sourceDetail } from "./import-source";

type Props = {
  importHistory: Browser["importHistory"];
  importSources: Browser["importSources"];
  onFailed: (error: unknown) => void;
  /** After an import, which added `added` visits; the dialog closes itself. */
  onImported: (added: number, source: ImportSource) => void;
  onOpenChange: (open: boolean) => void;
  /** After the imported visits are gone; the dialog closes itself. */
  onRemoved: () => void;
  onRemoveFailed: (error: unknown) => void;
  open: boolean;
  removeImportedHistory: Browser["removeImportedHistory"];
};

/**
 * Copies another browser's history into this one, and takes it out again. An
 * import goes on while the dialog is closed.
 */
export const ImportDialog = ({
  importHistory,
  importSources,
  onFailed,
  onImported,
  onOpenChange,
  onRemoved,
  onRemoveFailed,
  open,
  removeImportedHistory,
}: Props) => {
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [task, setTask] = useState<Task>(Task.Choosing());
  // Closing on the question of removing answers it. It goes as the dialog
  // opens again, not while it closes, which would show the choice on its way
  // out.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && task.kind === TaskKind.ConfirmingRemoval) {
      setTask(Task.Choosing());
    }
  }
  const found = useSources(
    importSources,
    open && task.kind === TaskKind.Choosing,
  );

  const sources = found.status === Finding.Found ? found.sources : [];
  const source =
    sources.find((candidate) => candidate.id === picked) ?? sources[0];

  const startImport = (from: ImportSource) => {
    setTask(Task.Importing(from, undefined));
    importHistory(from.id, (progress) => {
      setTask(Task.Importing(from, progress));
    })
      .then((added) => {
        onOpenChange(false);
        onImported(added, from);
      }, onFailed)
      .finally(() => {
        setTask(Task.Choosing());
      });
  };

  const removeImported = () => {
    setTask(Task.Removing());
    removeImportedHistory()
      .then(() => {
        onOpenChange(false);
        onRemoved();
      }, onRemoveFailed)
      .finally(() => {
        setTask(Task.Choosing());
      });
  };

  switch (task.kind) {
    case TaskKind.Choosing:
      return (
        <ModalDialog
          footer={
            <>
              {found.status === Finding.Found && found.imported && (
                <span className={removeStyles}>
                  <Button
                    onClick={() => {
                      setTask(Task.ConfirmingRemoval());
                    }}
                    variant="dangerGhost"
                  >
                    Remove imported history
                  </Button>
                </span>
              )}
              <ModalDialog.CloseButton variant="ghost">
                Cancel
              </ModalDialog.CloseButton>
              <Button
                disabled={source === undefined}
                onClick={() => {
                  if (source !== undefined) {
                    startImport(source);
                  }
                }}
                variant="accent"
              >
                Import
              </Button>
            </>
          }
          onOpenChange={onOpenChange}
          open={open}
          title="Import history"
        >
          <Sources found={found} onPick={setPicked} picked={source?.id} />
        </ModalDialog>
      );
    case TaskKind.Importing:
      return (
        <ModalDialog
          footer={
            <ModalDialog.CloseButton variant="ghost">
              Close
            </ModalDialog.CloseButton>
          }
          onOpenChange={onOpenChange}
          open={open}
          title={`Importing from ${task.source.from}`}
        >
          <Progress progress={task.progress} />
        </ModalDialog>
      );
    case TaskKind.ConfirmingRemoval:
    case TaskKind.Removing:
      return (
        <ModalDialog
          footer={
            <>
              <Button
                onClick={() => {
                  setTask(Task.Choosing());
                }}
                variant="ghost"
              >
                Back
              </Button>
              <Button
                loading={task.kind === TaskKind.Removing}
                onClick={removeImported}
                variant="danger"
              >
                Remove
              </Button>
            </>
          }
          onOpenChange={onOpenChange}
          open={open}
          title="Remove imported history?"
        >
          <p className={textStyles}>
            Every visit you imported goes away. Pages you visited here stay, and
            nothing changes in your other browsers.
          </p>
        </ModalDialog>
      );
  }
};

/** What the dialog is doing. */
enum TaskKind {
  Choosing,
  ConfirmingRemoval,
  Importing,
  Removing,
}

const Task = {
  Choosing: () => ({ kind: TaskKind.Choosing as const }),
  ConfirmingRemoval: () => ({ kind: TaskKind.ConfirmingRemoval as const }),
  Importing: (source: ImportSource, progress: ImportProgress | undefined) => ({
    kind: TaskKind.Importing as const,
    progress,
    source,
  }),
  Removing: () => ({ kind: TaskKind.Removing as const }),
};

type Task = ReturnType<(typeof Task)[keyof typeof Task]>;

/** How looking for other browsers stands. */
enum Finding {
  Failed,
  Found,
  Looking,
}

const Found = {
  Failed: (error: unknown) => ({ error, status: Finding.Failed as const }),
  Found: (found: ImportSources) => ({
    ...found,
    status: Finding.Found as const,
  }),
  Looking: () => ({ status: Finding.Looking as const }),
};

type Found = ReturnType<(typeof Found)[keyof typeof Found]>;

/**
 * The other browsers' profiles, looked for each time `choosing` starts: as the
 * dialog opens, and after an import that failed partway.
 */
const useSources = (
  importSources: Browser["importSources"],
  choosing: boolean,
): Found => {
  const [found, setFound] = useState<Found>(Found.Looking());
  useEffect(() => {
    let current = true;
    if (choosing) {
      importSources().then(
        (sources) => {
          if (current) {
            setFound(Found.Found(sources));
          }
        },
        (error: unknown) => {
          if (current) {
            setFound(Found.Failed(error));
          }
        },
      );
    }
    return () => {
      current = false;
    };
  }, [choosing, importSources]);
  return found;
};

type SourcesProps = {
  found: Found;
  onPick: (id: string) => void;
  picked: string | undefined;
};

/** The profiles to pick from, or why there are none. */
const Sources = ({ found, onPick, picked }: SourcesProps) => {
  switch (found.status) {
    case Finding.Looking:
      return <Loading>Looking for other browsers…</Loading>;
    case Finding.Failed:
      return (
        <EmptyState
          hint={
            found.error instanceof Error
              ? found.error.message
              : String(found.error)
          }
          title="Couldn't look for other browsers"
          tone="warning"
        />
      );
    case Finding.Found:
      return found.sources.length === 0 ? (
        <EmptyState
          hint="Chrome, Chromium, Brave and Edge show up here once you've used them on this computer."
          icon={BrowserIcon}
          title="No other browsers found"
        />
      ) : (
        <>
          <p className={textStyles}>
            Copies the pages you visited in the last 90 days. Importing again
            adds only what's new, and nothing is sent to the other browser.
          </p>
          <ChoiceList
            aria-label="Import from"
            onValueChange={onPick}
            value={picked}
          >
            {found.sources.map((source) => (
              <RadioRow
                detail={sourceDetail(source)}
                icon={<UserCircleIcon />}
                key={source.id}
                name={source.profile}
                value={source.id}
              />
            ))}
          </ChoiceList>
        </>
      );
  }
};

/** How far the import has got: a bar over its figures. */
const Progress = ({ progress }: { progress: ImportProgress | undefined }) =>
  progress === undefined ? (
    <Loading>Reading its history…</Loading>
  ) : (
    <div className={progressStyles}>
      <div
        aria-label="Visits imported"
        aria-valuemax={progress.total}
        aria-valuemin={0}
        aria-valuenow={progress.done}
        className={trackStyles}
        role="progressbar"
        // Inline because the share is a runtime value Panda cannot extract.
        style={
          { "--share": share(progress) } as CSSProperties & {
            "--share": number;
          }
        }
      />
      <div className={figuresStyles}>
        <span>
          {progress.done.toLocaleString()} of {progress.total.toLocaleString()}{" "}
          visits
        </span>
        <span>You can close this; it keeps going.</span>
      </div>
    </div>
  );

const share = ({ done, total }: ImportProgress): number =>
  total === 0 ? 1 : done / total;

const removeStyles = css({ marginInlineEnd: "auto" });

const textStyles = css({ color: "muted", fontSize: "sm", margin: 0 });

const progressStyles = flex({ direction: "column", gap: 2.5, paddingBlock: 2 });

const trackStyles = css({
  _after: {
    backgroundColor: "accent",
    borderRadius: "full",
    content: '""',
    inset: 0,
    position: "absolute",
    transform: "translateX(calc((var(--share) - 1) * 100%))",
    transition: "transform {durations.normal} {easings.out}",
  },
  backgroundColor: "fill",
  blockSize: 1.5,
  borderRadius: "full",
  overflow: "hidden",
  position: "relative",
});

const figuresStyles = hstack({
  color: "muted",
  fontSize: "xs",
  fontVariantNumeric: "tabular-nums",
  justifyContent: "space-between",
});
