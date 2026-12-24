import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { useEffect, useMemo, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { Box } from "./boxes";
import type { Page } from "./documents";
import { Glass } from "./Glass";
import { TURNS } from "./making";
import { sizeText } from "./measure";
import { useLargePicture } from "./PageView";
import type { Part } from "./page-cuts";
import { shownSize } from "./page-cuts";
import type { PageFiles } from "./page-files";
import type { PageMaker } from "./scanner-service";
import type { Units } from "./settings";
import { isFocusLost } from "./useKeptFocus";

const MM_PER_INCH = 25.4;

type Props = {
  files: PageFiles;
  maker: Pick<PageMaker, "develop" | "remove">;
  page: Page;
  /** How many pages the crop is for. */
  count: number;
  units: Units;
  onCancel: () => void;
  onCrop: (part: Part) => void;
  onFailure: (error: unknown) => void;
};

/** A page with a box to keep part of it. */
export const CropView = ({
  count,
  files,
  maker,
  onCancel,
  onCrop,
  onFailure,
  page,
  units,
}: Props) => {
  const sheet = useMemo(() => {
    const { height, width } = shownSize(page);
    return {
      height: (height / page.dpi) * MM_PER_INCH,
      width: (width / page.dpi) * MM_PER_INCH,
    };
  }, [page]);
  const [box, setBox] = useState<Box>({
    ...sheet,
    angle: 0,
    id: 1,
    x: 0,
    y: 0,
  });
  const path = useLargePicture({
    maker,
    onFailure,
    page,
    turns: TURNS[page.turned],
  });
  const preview = useMemo(
    () =>
      path === undefined
        ? undefined
        : {
            boxes: [],
            dpi: page.dpi,
            glass: sheet,
            page: { ...shownSize(page), path },
            region: { ...sheet, x: 0, y: 0 },
          },
    [page, path, sheet],
  );
  const room = useRef<HTMLDivElement>(null);
  // The box takes focus once it is drawn, unless it went elsewhere meanwhile.
  useEffect(() => {
    room.current?.focus();
  }, []);
  const isDrawn = preview !== undefined;
  useEffect(() => {
    if (isDrawn && (isFocusLost() || document.activeElement === room.current)) {
      room.current?.querySelector("button")?.focus();
    }
  }, [isDrawn]);
  return (
    <>
      <div className={roomStyles} ref={room} tabIndex={-1}>
        {preview !== undefined && (
          <Glass
            boxes={[box]}
            files={files}
            glass={sheet}
            lamp={undefined}
            onDraw={(boxes) => {
              // A drag beside the box draws a new one, which replaces it.
              const last = boxes.at(-1);
              if (last !== undefined) {
                setBox(last);
              }
            }}
            onPick={undefined}
            onSelect={() => undefined}
            pictures={NONE}
            preview={preview}
            selected={box}
            zoom={1}
          />
        )}
      </div>
      <div className={footStyles}>
        <span className={sizeStyles} role="status">
          {sizeText(box, units, page.dpi)}
        </span>
        <Button onClick={onCancel} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button
          onClick={() => {
            onCrop({
              height: box.height / sheet.height,
              width: box.width / sheet.width,
              x: box.x / sheet.width,
              y: box.y / sheet.height,
            });
          }}
          size="sm"
          variant="accent"
        >
          {count > 1 ? `Crop ${String(count)} pages` : "Crop"}
        </Button>
      </div>
    </>
  );
};

const NONE = new Map();

const roomStyles = flex({
  direction: "column",
  flex: "1 1 0",
  minBlockSize: 60,
  outline: "none",
});

const footStyles = flex({
  align: "center",
  flexShrink: 0,
  gap: 2,
  minBlockSize: 7,
});

const sizeStyles = css({
  color: "muted",
  flexGrow: 1,
  fontSize: "ui",
  fontVariantNumeric: "tabular-nums",
});
