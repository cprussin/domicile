import type { Box } from "@domicile-desktop/sdk/desktop/windows";
import { useKeyboardWhile } from "@domicile-desktop/showcase-kit/desk";
import type { Found } from "@domicile-desktop/showcase-kit/finder";
import {
  FoundKind,
  isPrivateResult,
  useFinder,
} from "@domicile-desktop/showcase-kit/finder";
import { privateMark } from "@domicile-desktop/showcase-kit/private-mark";
import { useEffect, useRef, useState } from "react";

import type { Command } from "./command";
import { commandOf, PHRASES } from "./command";
import { Split } from "./layout";
import { Pane } from "./Pane";

type Props = {
  box: Box;
  onDone: () => void;
  onCommand: (command: Command) => void;
  /** Says how what the prompt opens next splits its neighbor. */
  onSplit: (split: Split) => void;
};

type Line = {
  key: string;
  label: string;
  detail: string;
  kind: string;
  isPrivate: boolean;
  run: () => void;
};

/** How many lines fit. */
const LINES = 8;

/** The desk's command line, which also opens apps, windows and pages. */
export const Prompt = ({ box, onCommand, onDone, onSplit }: Props) => {
  useKeyboardWhile(true);
  const { open, query, results, setQuery } = useFinder(onDone);
  const [picked, setPicked] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);

  const typed = query.trim().toLowerCase();
  const lines: readonly Line[] = [
    ...(typed === ""
      ? []
      : PHRASES.filter((phrase) => phrase.startsWith(typed))
    ).map((phrase) => ({
      detail: "",
      isPrivate: false,
      key: phrase,
      kind: "command",
      label: phrase,
      run: () => {
        onDone();
        commandOf(phrase.split(" ")).match({
          // Every phrase is a command: see `PHRASES`.
          Err: () => undefined,
          Ok: onCommand,
        });
      },
    })),
    ...results.map((result) => ({
      ...described(result),
      isPrivate: isPrivateResult(result),
      key: result.key,
      label: result.label,
      run: () => {
        open(result);
      },
    })),
  ];
  const first = Math.max(0, Math.min(picked - LINES + 1, lines.length - LINES));
  const now = lines[picked];
  const step = (by: number) => {
    if (lines.length > 0) {
      setPicked((picked + by + lines.length) % lines.length);
    }
  };
  return (
    <Pane
      active
      box={box}
      corner={
        lines.length === 0 ? undefined : `${picked + 1} of ${lines.length}`
      }
      title="run"
      z={2000}
    >
      <form
        className="prompt"
        onSubmit={(event) => {
          event.preventDefault();
          now?.run();
        }}
      >
        <label className="line">
          :
          <input
            aria-label="Run"
            autoComplete="off"
            onChange={(event) => {
              setQuery(event.target.value);
              setPicked(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onDone();
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                step(event.key === "ArrowDown" ? 1 : -1);
              } else if (event.key === "Tab") {
                event.preventDefault();
                setQuery(now?.label ?? query);
                setPicked(0);
              } else if (
                event.ctrlKey &&
                (event.key === "v" || event.key === "s")
              ) {
                event.preventDefault();
                onSplit(event.key === "v" ? Split.Beside : Split.Below);
                now?.run();
              }
            }}
            ref={field}
            spellCheck={false}
            value={query}
          />
        </label>
        <div className="lines" role="listbox">
          {lines.slice(first, first + LINES).map((line, index) => (
            <button
              {...privateMark(line.isPrivate)}
              aria-selected={first + index === picked}
              key={line.key}
              onClick={line.run}
              role="option"
              tabIndex={-1}
              type="button"
            >
              <span>{line.label}</span>
              <span>{line.detail}</span>
              <span>{line.kind}</span>
            </button>
          ))}
        </div>
        <p className="dim">
          Tab complete Enter open Ctrl+v beside Ctrl+s below Esc close
        </p>
      </form>
    </Pane>
  );
};

const described = (result: Found): Pick<Line, "detail" | "kind"> => {
  switch (result.kind) {
    case FoundKind.App: {
      return {
        detail: result.app.genericName ?? result.app.comment ?? "",
        kind: "app",
      };
    }
    case FoundKind.Window: {
      return { detail: "", kind: "window" };
    }
    case FoundKind.Web: {
      return { detail: "", kind: "web" };
    }
  }
};
