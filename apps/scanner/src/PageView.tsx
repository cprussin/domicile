import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { css } from "../styled-system/css";
import { flex } from "../styled-system/patterns";
import type { Page } from "./documents";
import { PagePicture } from "./PagePicture";
import type { PageFiles } from "./page-files";
import { cutRecipe } from "./recipe";
import type { PageMaker } from "./scanner-service";

type Props = {
  files: PageFiles;
  maker: Pick<PageMaker, "develop" | "remove">;
  page: Page;
  /** Its place among all pages, such as "Page 2 of 5". */
  place: string;
  onBack: () => void;
  onCrop: () => void;
  onTurn: (by: 1 | -1) => void;
  onRemove: () => void;
  onFailure: (error: unknown) => void;
};

/** The most pixels a side, enough for a large window at twice the density. */
const LONGEST = 2400;

/** One page, as large as fits. */
export const PageView = ({
  files,
  maker,
  onBack,
  onCrop,
  onFailure,
  onRemove,
  onTurn,
  page,
  place,
}: Props) => {
  const path = useLargePicture({ maker, onFailure, page });
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    back.current?.focus();
  }, []);
  return (
    <>
      <div className={roomStyles}>
        <PagePicture files={files} label={place} page={page} path={path} />
      </div>
      <div className={footStyles}>
        <Button onClick={onBack} ref={back} size="sm" variant="ghost">
          All pages
        </Button>
        <span className={placeStyles}>{place}</span>
        <Button
          onClick={() => {
            onTurn(-1);
          }}
          size="sm"
          variant="ghost"
        >
          Turn left
        </Button>
        <Button
          onClick={() => {
            onTurn(1);
          }}
          size="sm"
          variant="ghost"
        >
          Turn right
        </Button>
        <Button onClick={onCrop} size="sm" variant="ghost">
          Crop
        </Button>
        <Button onClick={onRemove} size="sm" variant="dangerGhost">
          Remove
        </Button>
      </div>
    </>
  );
};

/** The path of a large picture of a page, deleted once it is not shown. */
export const useLargePicture = ({
  maker,
  onFailure,
  page: { dpi, path },
  turns = "none",
}: Pick<Props, "maker" | "onFailure" | "page"> & {
  turns?: Parameters<typeof cutRecipe>[2]["turns"];
}): string | undefined => {
  const [made, setMade] = useState<string>();
  // A new callback must not remake the picture, which takes away what is on it.
  const fail = useEffectEvent(onFailure);
  useEffect(() => {
    let current = true;
    let shown: string | undefined;
    const drop = (old: string) => {
      maker.remove([old]).catch((error: unknown) => {
        // biome-ignore lint/suspicious/noConsole: the picture is not shown again
        console.error(`cannot delete the picture ${old}`, error);
      });
    };
    maker.develop(path, cutRecipe(dpi, false, { turns }), LONGEST).then(
      (developed) => {
        if (current) {
          shown = developed.page.path;
          setMade(shown);
        } else {
          drop(developed.page.path);
        }
      },
      (error: unknown) => {
        fail(error);
      },
    );
    return () => {
      current = false;
      setMade(undefined);
      if (shown !== undefined) {
        drop(shown);
      }
    };
  }, [dpi, maker, path, turns]);
  return made;
};

const roomStyles = css({
  containerType: "size",
  display: "grid",
  flex: "1 1 0",
  minBlockSize: 60,
  placeItems: "center",
});

const footStyles = flex({
  align: "center",
  flexShrink: 0,
  gap: 2,
  minBlockSize: 7,
  wrap: "wrap",
});

const placeStyles = css({
  color: "muted",
  flexGrow: 1,
  fontSize: "ui",
  fontVariantNumeric: "tabular-nums",
});
