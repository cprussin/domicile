import type { ElementAtPoint } from "@domicile-desktop/sdk/desktop/browser";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Textarea } from "@domicile-desktop/sdk-component-library/Textarea";
import type { MouseEvent, Ref } from "react";
import { useRef, useState } from "react";

import { css } from "../styled-system/css";
import { hstack, vstack } from "../styled-system/patterns";
import { bestSelectorOf, bundleFor, togglePick } from "./pick-bundle";

type Props = {
  /** The page's address, as the window shows it; Copy trims it. */
  address: string;
  /** Puts the bundle's text on the clipboard. */
  copy: (text: string) => Promise<void>;
  /**
   * The element at a point of the page, in whole CSS pixels from the view's
   * top left. See `domicile.browser.elementAt`.
   */
  elementAt: (x: number, y: number) => Promise<ElementAtPoint | undefined>;
  /** Leaves the mode, on Done or Escape. */
  onClose: () => void;
  /**
   * The note's field, which takes the window's keyboard focus while the mode
   * is on, so Escape reaches it. See `BrowserWindow`.
   */
  ref?: Ref<HTMLTextAreaElement> | undefined;
  /** The engine's id for the browser window. */
  window: string;
};

/**
 * A browser window's pick mode, drawn over its page: the element under the
 * pointer is outlined and named, a click adds it to a numbered list or takes
 * it out again, and a card holds the list, a note, and Copy, which puts the
 * page, the window, the note and the picks on the clipboard as text.
 *
 * A cover over the whole page takes the pointer, so the page sees no moves
 * or clicks while picking, and does not scroll.
 */
export const PickMode = ({
  address,
  copy,
  elementAt,
  onClose,
  ref,
  window,
}: Props) => {
  const [hovered, setHovered] = useState<ElementAtPoint | undefined>(
    undefined,
  );
  const [picks, setPicks] = useState<readonly ElementAtPoint[]>([]);
  const [note, setNote] = useState("");
  // One read at a time: a move during a read waits for it, and only the
  // latest of those is read next, so answers never land out of order.
  const reading = useRef(false);
  const waiting = useRef<{ x: number; y: number } | undefined>(undefined);
  // Whether the pointer is over the cover: a read that lands after it left
  // outlines nothing.
  const over = useRef(false);

  const hover = (point: { x: number; y: number }) => {
    if (reading.current) {
      waiting.current = point;
    } else {
      reading.current = true;
      elementAt(point.x, point.y)
        .then((element) => {
          reading.current = false;
          const next = waiting.current;
          waiting.current = undefined;
          if (next === undefined) {
            setHovered(over.current ? element : undefined);
          } else {
            hover(next);
          }
        })
        .catch((error: unknown) => {
          reading.current = false;
          waiting.current = undefined;
          setHovered(undefined);
          // biome-ignore lint/suspicious/noConsole: surfacing a failed read, such as the page navigating away
          console.error(
            "pick mode: reading the element under the pointer",
            error,
          );
        });
    }
  };

  const pick = (point: { x: number; y: number }) => {
    elementAt(point.x, point.y)
      .then((element) => {
        if (element !== undefined) {
          setPicks((picked) => togglePick(picked, element));
        }
      })
      .catch((error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: surfacing a failed read, such as the page navigating away
        console.error("pick mode: reading the clicked element", error);
      });
  };

  const copyBundle = () => {
    copy(bundleFor({ address, note, picks, window })).catch(
      (error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: surfacing a failed clipboard write
        console.error("pick mode: copying the picks", error);
      },
    );
  };

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape from the note or a button leaves the mode, as a dialog's would
    <div
      aria-label="Pick elements"
      className={modeStyles}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          onClose();
        }
      }}
      role="dialog"
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the pointer picks here, over the page; the card below is the keyboard's way through the mode */}
      <div
        className={coverStyles}
        onClick={(event) => {
          pick(pointIn(event));
        }}
        // Keeps the keyboard on the note, so Escape still leaves.
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        onPointerLeave={() => {
          over.current = false;
          waiting.current = undefined;
          setHovered(undefined);
        }}
        onPointerMove={(event) => {
          over.current = true;
          hover(pointIn(event));
        }}
      >
        {picks.map((picked, index) => (
          <div
            className={pickedStyles}
            key={bestSelectorOf(picked)}
            style={boxStyle(picked)}
          >
            <span className={badgeStyles}>{(index + 1).toString()}</span>
          </div>
        ))}
        {hovered !== undefined && (
          <div className={outlineStyles} style={boxStyle(hovered)}>
            <span className={labelStyles}>
              {hovered.tag} {bestSelectorOf(hovered)}
            </span>
          </div>
        )}
      </div>
      <div className={cardStyles}>
        {picks.length === 0 ? (
          <p className={hintStyles}>Click elements on the page to pick them.</p>
        ) : (
          <ol className={listStyles}>
            {picks.map((picked, index) => (
              <li className={rowStyles} key={bestSelectorOf(picked)}>
                {(index + 1).toString()}. {picked.tag} {bestSelectorOf(picked)}
              </li>
            ))}
          </ol>
        )}
        <Textarea
          aria-label="Note"
          onChange={(event) => {
            setNote(event.target.value);
          }}
          placeholder="What should change?"
          ref={ref}
          value={note}
        />
        <div className={buttonsStyles}>
          <Button disabled={picks.length === 0} onClick={copyBundle} size="sm">
            Copy
          </Button>
          <Button onClick={onClose} size="sm" variant="ghost">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
};

/** Where `event` is on the cover, which spans the view, in whole pixels. */
const pointIn = (
  event: MouseEvent<HTMLDivElement>,
): { x: number; y: number } => {
  const cover = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.floor(event.clientX - cover.left),
    y: Math.floor(event.clientY - cover.top),
  };
};

/** An element's box, read in the view, placed on the cover over it. */
const boxStyle = (element: ElementAtPoint) => ({
  blockSize: element.box.height,
  inlineSize: element.box.width,
  insetBlockStart: element.box.y,
  insetInlineStart: element.box.x,
});

// Over the page's whole box, as the window's other overlays are.
const modeStyles = css({
  inset: 0,
  position: "absolute",
});

// Takes every move and click meant for the page.
const coverStyles = css({
  cursor: "crosshair",
  inset: 0,
  overflow: "hidden",
  position: "absolute",
});

// The outline and the picks ignore the pointer, so the cover hears it.
const outlineStyles = css({
  backgroundColor: "color-mix(in oklab, {colors.accent} 10%, transparent)",
  outline: "2px solid {colors.accent}",
  pointerEvents: "none",
  position: "absolute",
});

const pickedStyles = css({
  outline: "2px dashed {colors.accent}",
  pointerEvents: "none",
  position: "absolute",
});

// Above the outline's top left corner, as DevTools' element label.
const labelStyles = css({
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "sm",
  color: "foreground",
  fontSize: "xs",
  insetBlockEnd: "100%",
  insetInlineStart: 0,
  maxInlineSize: 88,
  overflow: "hidden",
  paddingInline: 1.5,
  position: "absolute",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

const badgeStyles = css({
  backgroundColor: "accent",
  borderRadius: "full",
  color: "background",
  fontSize: "xs",
  fontWeight: "semibold",
  insetBlockStart: -2,
  insetInlineStart: -2,
  minInlineSize: 5,
  paddingInline: 1,
  position: "absolute",
  textAlign: "center",
});

// A popover's card, at the page's bottom trailing corner, clear of the
// address bar's popups.
const cardStyles = vstack({
  alignItems: "stretch",
  backgroundColor: "card",
  border: "1px solid {colors.border}",
  borderRadius: "lg",
  boxShadow: "lifted",
  color: "foreground",
  gap: 2,
  inlineSize: 80,
  insetBlockEnd: 2,
  insetInlineEnd: 2,
  maxBlockSize: "calc(100% - {spacing.4})",
  overflowY: "auto",
  paddingBlock: 3,
  paddingInline: 3.5,
  position: "absolute",
});

const hintStyles = css({
  color: "muted",
  fontSize: "sm",
});

const listStyles = vstack({
  alignItems: "stretch",
  fontSize: "sm",
  gap: 1,
});

const rowStyles = css({
  overflowWrap: "anywhere",
});

const buttonsStyles = hstack({
  gap: 2,
  justifyContent: "flex-end",
});
