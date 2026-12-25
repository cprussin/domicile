import type { Found } from "@domicile-desktop/showcase-kit/finder";
import {
  FoundKind,
  isPrivateResult,
  useFinder,
  useFinderElements,
} from "@domicile-desktop/showcase-kit/finder";
import { privateMark } from "@domicile-desktop/showcase-kit/private-mark";
import { useState } from "react";

import type { Place } from "./kept-sheet";
import type { Point } from "./sheet";
import { centerOf, squareAt, squareNamed } from "./sheet";

type Props = {
  places: readonly Place[];
  /** The square a window is in. */
  squareOf: (id: string) => string;
  onGo: (point: Point) => void;
  onDone: () => void;
};

type Line = {
  key: string;
  label: string;
  detail: string;
  isPrivate?: boolean;
  run: () => void;
};

/** Goes to a place, a square or a window, or opens an app or a page. */
export const GoBox = ({ onDone, onGo, places, squareOf }: Props) => {
  const { open, query, results, setQuery } = useFinder(onDone);
  const [picked, setPicked] = useState(0);
  const { field, list } = useFinderElements(picked);

  const goTo = (point: Point) => () => {
    onDone();
    onGo(point);
  };
  const square = squareNamed(query);
  const typed = query.trim().toLowerCase();
  const lines: readonly Line[] = [
    ...(square === undefined
      ? []
      : [
          {
            detail: "Square",
            key: "square",
            label: typed.toUpperCase(),
            run: goTo(centerOf(square)),
          },
        ]),
    ...places
      .filter(({ name }) => name !== "" && name.toLowerCase().includes(typed))
      .map((place) => ({
        detail: `Place in ${squareAt(place)}`,
        key: place.id,
        label: place.name,
        run: goTo(place),
      })),
    ...results.map((result) => ({
      detail: detailOf(result, squareOf),
      isPrivate: isPrivateResult(result),
      key: result.key,
      label: result.label,
      run: () => {
        open(result);
      },
    })),
  ];
  const step = (by: number) => {
    if (lines.length > 0) {
      setPicked((picked + by + lines.length) % lines.length);
    }
  };
  return (
    <form
      className="go"
      onSubmit={(event) => {
        event.preventDefault();
        lines[picked]?.run();
      }}
    >
      <input
        aria-label="Go to"
        autoComplete="off"
        onChange={(event) => {
          setQuery(event.target.value);
          setPicked(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            step(event.key === "ArrowDown" ? 1 : -1);
          }
        }}
        placeholder="Go to a place, a square like C4, an app or a page"
        ref={field}
        spellCheck={false}
        value={query}
      />
      <div className="found" ref={list} role="listbox">
        {lines.map(({ detail, isPrivate, key, label, run }, at) => (
          <button
            {...privateMark(isPrivate)}
            aria-selected={at === picked}
            key={key}
            onClick={run}
            role="option"
            tabIndex={-1}
            type="button"
          >
            <span>{label}</span>
            <small>{detail}</small>
          </button>
        ))}
      </div>
    </form>
  );
};

const detailOf = (result: Found, squareOf: (id: string) => string): string => {
  switch (result.kind) {
    case FoundKind.App: {
      return "App";
    }
    case FoundKind.Window: {
      return `Window in ${squareOf(result.id)}`;
    }
    case FoundKind.Web: {
      return "Web";
    }
  }
};
