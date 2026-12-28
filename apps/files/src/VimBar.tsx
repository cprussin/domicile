import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { Kbd } from "@domicile-desktop/sdk-component-library/Kbd";
import { useRef, useState } from "react";

import { css } from "../styled-system/css";
import type { Vim } from "./useVim";
import { LineKind, Mode } from "./useVim";

/** The most ways to go on that show at once. */
const MOST_SHOWN = 12;

/**
 * What the vim-style keys are up to, over the end of the files: the keys so
 * far and what they can go on to be, or the line being typed.
 */
export const VimBar = ({ vim }: { vim: Vim }) => {
  if (vim.line !== undefined) {
    return <VimLine kind={vim.line} vim={vim} />;
  } else if (
    vim.keys !== "" ||
    vim.said !== undefined ||
    vim.mode !== Mode.Normal
  ) {
    return (
      <div
        className={barStyles}
        data-small={vim.hints.length === 0 ? "" : undefined}
      >
        {vim.hints.length > 0 && (
          <ul className={hintsStyles}>
            {vim.hints.map(({ rest, says }) => (
              <li key={rest}>
                <Kbd>{rest}</Kbd> {says}
              </li>
            ))}
          </ul>
        )}
        <output
          className={saidStyles}
          data-wrong={vim.said?.wrong === true ? "" : undefined}
        >
          {vim.said?.text ?? MODES[vim.mode]}
          {vim.keys !== "" && <Kbd>{vim.keys}</Kbd>}
        </output>
      </div>
    );
  } else {
    return undefined;
  }
};

const MODES: Record<Mode, string> = {
  [Mode.Normal]: "",
  [Mode.Tagging]: "Picking one by one",
  [Mode.Visual]: "Picking a range",
};

/**
 * The line being typed. Tab goes through how it can go on, Up and Down through
 * those typed before.
 */
const VimLine = ({ kind, vim }: { kind: LineKind; vim: Vim }) => {
  const [text, setText] = useState("");
  /** What was typed, how that can go on, and which of those the line shows. */
  const [offer, setOffer] = useState<{
    at: number | undefined;
    lines: readonly string[];
  }>(NO_OFFER);
  const [back, setBack] = useState(0);

  /** What the ways to go on are asked for. */
  const asked = useRef("");

  const type = (next: string) => {
    asked.current = next;
    setText(next);
    setBack(0);
    if (kind === LineKind.Find) {
      vim.onFind(next);
    } else {
      vim.complete(next).then(
        (lines) => {
          // A slow drive answers after more is typed.
          if (asked.current === next) {
            setOffer({ at: undefined, lines });
          }
        },
        (error: unknown) => {
          // biome-ignore lint/suspicious/noConsole: a bug, which nothing else tells
          console.error("completing a line broke", error);
        },
      );
    }
  };
  const goOn = (by: -1 | 1) => {
    const { at, lines } = offer;
    const next = at === undefined && by === -1 ? -1 : (at ?? -1) + by;
    const index = (next + lines.length) % lines.length;
    const line = lines[index];
    if (line !== undefined) {
      setText(line);
      // The only way on is taken, so the next Tab goes on from it.
      if (lines.length === 1) {
        type(line);
      } else {
        setOffer({ at: index, lines });
      }
    }
  };
  const goBack = (by: -1 | 1) => {
    const next = Math.min(Math.max(back + by, 0), vim.history.length);
    const line = next === 0 ? "" : (vim.history.at(-next) ?? "");
    asked.current = line;
    setBack(next);
    setText(line);
    setOffer(NO_OFFER);
  };

  const first = Math.max((offer.at ?? 0) - MOST_SHOWN + 1, 0);
  return (
    <div className={barStyles}>
      {offer.lines.length > 0 && (
        <ul aria-label="Ways to go on" className={offersStyles}>
          {offer.lines.slice(first, first + MOST_SHOWN).map((line, index) => (
            <li
              data-current={first + index === offer.at ? "" : undefined}
              key={line}
            >
              {line}
            </li>
          ))}
        </ul>
      )}
      <Input
        aria-label={kind === LineKind.Find ? "Find in this folder" : "Command"}
        onBlur={() => {
          vim.onLine(undefined);
        }}
        onChange={({ target }) => {
          type(target.value);
        }}
        onKeyDown={(event) => {
          switch (event.key) {
            case "Enter": {
              vim.onLine(text);
              break;
            }
            case "Escape": {
              vim.onLine(undefined);
              break;
            }
            case "Backspace": {
              if (text === "") {
                vim.onLine(undefined);
              }
              break;
            }
            case "Tab": {
              event.preventDefault();
              if (offer.lines.length > 0) {
                goOn(event.shiftKey ? -1 : 1);
              }
              break;
            }
            case "ArrowUp": {
              event.preventDefault();
              goBack(1);
              break;
            }
            case "ArrowDown": {
              event.preventDefault();
              goBack(-1);
              break;
            }
          }
        }}
        prefixIcon={<Kbd>{kind === LineKind.Find ? "/" : ":"}</Kbd>}
        ref={focus}
        size="sm"
        spellCheck={false}
        suffixIcon={
          kind === LineKind.Find && text !== "" ? (
            <span>{vim.matches === 0 ? "None" : `${vim.matches} found`}</span>
          ) : undefined
        }
        value={text}
      />
    </div>
  );
};

const NO_OFFER = { at: undefined, lines: [] };

const focus = (input: HTMLInputElement | null) => {
  if (input !== null) {
    input.focus();
  }
};

const barStyles = css({
  // Only as wide as its words, so it hides no more than it must.
  "&[data-small]": {
    insetInlineEnd: "auto",
    maxInlineSize: "calc(100% - {spacing.6})",
  },
  backgroundColor: "raised",
  borderColor: "divider",
  borderRadius: "xl",
  borderStyle: "solid",
  borderWidth: "1px",
  boxShadow: "lifted",
  display: "grid",
  fontSize: "ui",
  gap: 2,
  insetBlockEnd: 3,
  insetInline: 3,
  padding: 2,
  position: "absolute",
  zIndex: 2,
});

const hintsStyles = css({
  "& > li": { alignItems: "baseline", display: "flex", gap: 2 },
  // Shown only to someone who stops to think.
  animation: "appear {durations.fast} {easings.out} {durations.slow} backwards",
  color: "muted",
  columnGap: 4,
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax({spacing.44}, 1fr))",
  listStyle: "none",
  margin: 0,
  padding: 1,
  rowGap: 1.5,
});

const offersStyles = css({
  "& > li": {
    "&[data-current]": { backgroundColor: "accentTint" },
    borderRadius: "md",
    overflow: "hidden",
    paddingBlock: 1,
    paddingInline: 2,
    textOverflow: "ellipsis",
    whiteSpace: "pre",
  },
  listStyle: "none",
  margin: 0,
  padding: 0,
});

const saidStyles = css({
  "&[data-wrong]": { color: "danger" },
  alignItems: "center",
  display: "flex",
  gap: 3,
  justifyContent: "space-between",
  minBlockSize: 6,
  paddingInline: 1,
});
