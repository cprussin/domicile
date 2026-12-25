import type { Found } from "@domicile-desktop/showcase-kit/finder";
import {
  FoundKind,
  isPrivateResult,
  useFinder,
  useFinderElements,
} from "@domicile-desktop/showcase-kit/finder";
import { privateMark } from "@domicile-desktop/showcase-kit/private-mark";

import { AlertBox } from "./AlertBox";
import { Sprite } from "./Sprite";
import { LENS } from "./sprites";

/** Finds an application, a window or a page by typed words. */
export const FindBox = ({ onDone }: { onDone: () => void }) => {
  const { open, picked, query, results, setQuery, step } = useFinder(onDone);
  const { field, list } = useFinderElements(picked);
  return (
    <AlertBox picture={<Sprite rows={LENS} scale={4} />}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const result = results[picked];
          if (result !== undefined) {
            open(result);
          }
        }}
      >
        <input
          aria-label="Find"
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              onDone();
            } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              step(event.key === "ArrowDown" ? 1 : -1);
            }
          }}
          placeholder="Find an app, a window or a page"
          ref={field}
          spellCheck={false}
          value={query}
        />
        <div className="found" ref={list} role="listbox">
          {results.map((result, index) => (
            <button
              {...privateMark(isPrivateResult(result))}
              aria-selected={index === picked}
              key={result.key}
              onClick={() => {
                open(result);
              }}
              role="option"
              tabIndex={-1}
              type="button"
            >
              {result.label}
              <span>{kindName(result)}</span>
            </button>
          ))}
        </div>
      </form>
    </AlertBox>
  );
};

const kindName = ({ kind }: Found): string => {
  switch (kind) {
    case FoundKind.App: {
      return "App";
    }
    case FoundKind.Window: {
      return "Open now";
    }
    case FoundKind.Web: {
      return "Web";
    }
  }
};
