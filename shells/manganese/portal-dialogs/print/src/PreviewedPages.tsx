import { logger } from "@domicile-desktop/sdk/logger";
import type { PageRange, PrintedPage } from "@domicile-desktop/sdk/portal";
import { Loading } from "@domicile-desktop/sdk-component-library/Loading";
import { PanelNote } from "@domicile-desktop/sdk-component-library/PanelNote";
import { useEffect, useRef, useState } from "react";
import { css, cva } from "../styled-system/css";
import { center, flex } from "../styled-system/patterns";
import type { PrintPortals } from "./print-portals";
import { pickedPages } from "./sheets";
import type { Pages } from "./usePrintPages";
import { PagesKind } from "./usePrintPages";

const log = logger("dialogs");

type Props = {
  /** The print dialog's request. */
  dialog: number;
  /** Whether it prints in black and white. */
  grayscale: boolean;
  pages: Exclude<Pages, { kind: PagesKind.None }>;
  /** The pages to show; every one when empty. */
  picked: readonly PageRange[];
  portals: PrintPortals;
  /** Whether each sheet of paper takes two pages. */
  twoSided: boolean;
};

/** The sheets a print dialog prints, one under another. A click zooms. */
export const PreviewedPages = ({
  dialog,
  grayscale,
  pages,
  picked,
  portals,
  twoSided,
}: Props) => {
  const [well, setWell] = useState<HTMLElement | null>(null);
  const [zoomed, setZoomed] = useState(false);
  switch (pages.kind) {
    case PagesKind.Drawing:
      return (
        <div className={emptyStyles}>
          <Loading>Getting the pages ready…</Loading>
        </div>
      );
    case PagesKind.Failed:
      return (
        <div className={emptyStyles}>
          <PanelNote tone="warning">
            The pages can’t be shown. You can still print them.
          </PanelNote>
        </div>
      );
    case PagesKind.Drawn: {
      const { print, stale } = pages;
      const total = print.pages.length;
      const shown = pickedPages(print.pages, picked);
      return shown.length === 0 ? (
        <div className={emptyStyles}>
          <PanelNote>
            {total === 1
              ? "The document has 1 page."
              : `The document has ${String(total)} pages.`}
          </PanelNote>
        </div>
      ) : (
        <section
          aria-busy={stale}
          aria-label="Preview"
          className={wellStyles}
          ref={setWell}
          // A scroller takes the arrow keys only when it can be focused.
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls
          tabIndex={0}
        >
          {well !== null &&
            shown.map(({ number, size }, index) => (
              <Sheet
                caption={caption(number, total, twoSided, index)}
                dialog={dialog}
                document={print.document}
                grayscale={grayscale}
                key={number}
                number={number}
                onZoom={() => {
                  setZoomed((was) => !was);
                }}
                portals={portals}
                size={size}
                well={well}
                zoomed={zoomed}
              />
            ))}
        </section>
      );
    }
  }
};

type SheetProps = {
  caption: string;
  dialog: number;
  document: number;
  grayscale: boolean;
  number: number;
  onZoom: () => void;
  portals: PrintPortals;
  size: PrintedPage;
  /** What scrolls the sheets. */
  well: HTMLElement;
  zoomed: boolean;
};

/** A page on its white sheet. Its picture is fetched while it is near. */
const Sheet = ({
  caption,
  dialog,
  document,
  grayscale,
  number,
  onZoom,
  portals,
  size,
  well,
  zoomed,
}: SheetProps) => {
  const sheet = useRef<HTMLButtonElement>(null);
  const near = useNear(sheet, well);
  return (
    <figure className={figureStyles}>
      <button
        aria-label={zoomed ? "Zoom out" : "Zoom in"}
        className={sheetStyles({
          grayscale,
          landscape: size.width > size.height,
          zoomed,
        })}
        onClick={(event) => {
          const { currentTarget } = event;
          onZoom();
          requestAnimationFrame(() => {
            currentTarget.scrollIntoView({ block: "start" });
          });
        }}
        ref={sheet}
        style={{
          aspectRatio: `${String(size.width)} / ${String(size.height)}`,
        }}
        type="button"
      >
        {near && (
          <Picture
            dialog={dialog}
            document={document}
            number={number}
            portals={portals}
          />
        )}
      </button>
      <figcaption className={captionStyles}>{caption}</figcaption>
    </figure>
  );
};

/** A page's picture; the last drawing's until a new one has come. */
const Picture = ({
  dialog,
  document,
  number,
  portals,
}: Pick<SheetProps, "dialog" | "document" | "number" | "portals">) => {
  const [frame, setFrame] = useState<string | undefined>(undefined);
  useEffect(() => {
    let current = true;
    portals
      .printPage(dialog, document, number)
      .then((drawn) => {
        if (current) {
          drawn.match({
            Err: (error) => {
              log.debug("a page went before its picture came", error);
            },
            Ok: setFrame,
          });
        }
      })
      .catch((error: unknown) => {
        log.error("fetching a printed page broke", error);
      });
    return () => {
      current = false;
    };
  }, [dialog, document, number, portals]);
  return (
    frame !== undefined && (
      <img
        alt={`Page ${String(number)}`}
        className={pictureStyles}
        src={frame}
      />
    )
  );
};

/** Whether `element` is within a screenful of what `scroller` shows. */
const useNear = (
  element: { readonly current: Element | null },
  scroller: Element,
): boolean => {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (records) => {
        const last = records.at(-1);
        if (last !== undefined) {
          setNear(last.isIntersecting);
        }
      },
      { root: scroller, rootMargin: "100% 0%" },
    );
    if (element.current !== null) {
      observer.observe(element.current);
    }
    return () => {
      observer.disconnect();
    };
  }, [element, scroller]);
  return near;
};

/** Under the sheet shown `index`th. */
const caption = (
  number: number,
  total: number,
  twoSided: boolean,
  index: number,
): string => {
  const page = `Page ${String(number)} of ${String(total)}`;
  return twoSided
    ? `${page}, ${index % 2 === 0 ? "front" : "back"} of sheet ${String(Math.floor(index / 2) + 1)}`
    : page;
};

const wellStyles = flex({
  "&[aria-busy=true] button": { opacity: "inactive" },
  align: "safe center",
  backgroundColor: "color-mix(in oklab, {colors.background} 88%, black)",
  borderRadius: "lg",
  direction: "column",
  gap: 5,
  minBlockSize: 0,
  overflow: "auto",
  padding: 5,
  scrollbarWidth: "thin",
});

const emptyStyles = center({
  backgroundColor: "color-mix(in oklab, {colors.background} 88%, black)",
  borderRadius: "lg",
  minBlockSize: 0,
  padding: 5,
});

// `safe`: a zoomed sheet is wider than the well, and scrolls from its edge.
const figureStyles = flex({
  align: "safe center",
  direction: "column",
  flexShrink: 0,
  gap: 2,
  inlineSize: "full",
  margin: 0,
});

// Paper is white in either theme.
const sheetStyles = cva({
  base: {
    backgroundColor: "white",
    border: "none",
    boxShadow: "lifted",
    display: "block",
    flexShrink: 0,
    overflow: "hidden",
    padding: 0,
    scrollMarginBlock: 5,
    transition: "opacity {durations.fast} {easings.out}",
  },
  compoundVariants: [
    // 11 inches, and 8.5.
    { css: { inlineSize: 264 }, landscape: true, zoomed: true },
    { css: { inlineSize: 204 }, landscape: false, zoomed: true },
  ],
  variants: {
    grayscale: { false: {}, true: { filter: "grayscale(1)" } },
    landscape: {
      false: {},
      true: {},
    },
    zoomed: {
      false: { cursor: "zoom-in", inlineSize: "full" },
      true: { cursor: "zoom-out" },
    },
  },
});

const pictureStyles = css({
  blockSize: "full",
  display: "block",
  inlineSize: "full",
  objectFit: "contain",
});

const captionStyles = css({ color: "muted", fontSize: "xs" });
